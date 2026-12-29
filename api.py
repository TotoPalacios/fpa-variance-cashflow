"""thin fastapi wrapper exposing fpa_engine analytics for the react cockpit."""

from __future__ import annotations

import math
import threading
from collections import OrderedDict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from fpa_engine.data_gen import REGION_CONFIGS
from fpa_engine.forecast import (
    SCENARIO_PRESETS,
    ForecastAssumptions,
    run_driver_forecast,
    run_scenario_comparison,
)
from fpa_engine.monte_carlo import (
    DEFAULT_MC_SEED,
    DEFAULT_N_PATHS,
    run_monte_carlo,
    run_tornado_sensitivity,
)
from fpa_engine.statements import (
    DEFAULT_BEGINNING_CASH_USD,
    aggregate_quarterly_statements,
    build_monthly_statements,
    validate_statement_identities,
)
from fpa_engine.variance import build_waterfall_table, compute_pvm_fx_bridge, summarize_bridge
from fpa_engine.warehouse import FPAWarehouse

RECON_TOL = 1e-6


class AssumptionsPayload(BaseModel):
    """configurable driver assumptions for forecast and monte carlo requests."""

    horizon_months: int = Field(default=18, ge=1, le=36)
    take_rate_bps_delta: float = Field(default=0.0, ge=-200.0, le=200.0)
    churn_bps_delta: float = Field(default=0.0, ge=-300.0, le=300.0)
    cac_pct_delta: float = Field(default=0.0, ge=-0.8, le=1.5)
    dso_days_delta: float = Field(default=0.0, ge=-30.0, le=45.0)
    dpo_days_delta: float = Field(default=0.0, ge=-30.0, le=45.0)
    fx_shock_pct: float = Field(default=0.0, ge=-0.5, le=1.0)
    volume_growth_annual: float = Field(default=0.18, ge=-0.5, le=1.0)
    cogs_bps_delta: float = Field(default=0.0, ge=-500.0, le=500.0)
    opex_growth_annual: float = Field(default=0.10, ge=-0.3, le=0.6)


class ForecastRequest(BaseModel):
    """request payload for driver-based forecast and scenario comparison."""

    business_lines: list[str] | None = None
    currencies: list[str] | None = None
    preset: str | None = None
    assumptions: AssumptionsPayload | None = None


class MonteCarloRequest(BaseModel):
    """request payload for correlated monte carlo simulation and oat tornado."""

    business_lines: list[str] | None = None
    currencies: list[str] | None = None
    assumptions: AssumptionsPayload | None = None
    n_paths: int = Field(default=DEFAULT_N_PATHS, ge=100, le=20_000)
    seed: int = Field(default=DEFAULT_MC_SEED, ge=0, le=999_999)
    tornado_target: Literal["fcf", "ebitda"] = "fcf"


class _ResponseCache:
    """thread-safe bounded lru cache for deterministic api responses."""

    def __init__(self, maxsize: int = 256) -> None:
        self._maxsize = maxsize
        self._lock = threading.Lock()
        self._items: OrderedDict[Any, Any] = OrderedDict()

    def get(self, key: Any) -> Any | None:
        with self._lock:
            if key not in self._items:
                return None
            self._items.move_to_end(key)
            return self._items[key]

    def set(self, key: Any, value: Any) -> None:
        with self._lock:
            self._items[key] = value
            self._items.move_to_end(key)
            while len(self._items) > self._maxsize:
                self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


response_cache = _ResponseCache(maxsize=256)
_forecast_aux_cache = _ResponseCache(maxsize=128)


def _norm_list_key(items: list[str] | None) -> tuple[str, ...] | None:
    if items is None:
        return None
    return tuple(sorted(items))


def _assumptions_key(assumptions: ForecastAssumptions) -> tuple[Any, ...]:
    return tuple(sorted(asdict(assumptions).items()))


class WarehouseStore:
    """in-memory cache of materialized warehouse dataframes (no shared duckdb conn)."""

    def __init__(self, data_dir: str = "data") -> None:
        self.data_dir = data_dir
        self._data: dict[str, Any] | None = None

    def load(self) -> dict[str, Any]:
        """materialize all warehouse marts once and close duckdb connection."""
        with FPAWarehouse(data_dir=self.data_dir, auto_generate=True) as wh:
            self._data = {
                "actuals": wh.get_actuals(),
                "budget": wh.get_budget(),
                "monthly_grain": wh.get_monthly_grain(),
                "consolidated_monthly": wh.get_consolidated_monthly(),
                "driver_kpis": wh.get_driver_kpis(),
                "nan_inf_audit": wh.validate_no_nan_or_inf(),
            }
        response_cache.clear()
        _forecast_aux_cache.clear()
        return self._data

    def get(self) -> dict[str, Any]:
        """return cached materialized dataframes, loading lazily if needed."""
        if self._data is None:
            return self.load()
        return self._data


store = WarehouseStore()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """materialize warehouse marts at startup."""
    store.load()
    yield


app = FastAPI(
    title="FP&A Variance & Cash Flow Engine API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _clean_value(val: Any) -> Any:
    """convert numpy/pandas scalars to json-safe python primitives without nan or inf."""
    if isinstance(val, (pd.Timestamp, np.datetime64)):
        return pd.Timestamp(val).strftime("%Y-%m-%d")
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    if isinstance(val, (np.integer, int)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        fval = float(val)
        if not math.isfinite(fval):
            return 0.0
        return fval
    if isinstance(val, dict):
        return {str(k): _clean_value(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_clean_value(v) for v in val]
    return val


def _df_to_records(df: pd.DataFrame) -> list[dict[str, Any]]:
    """serialize a dataframe to a list of json-safe dicts."""
    if df.empty:
        return []
    records = df.to_dict(orient="records")
    return [_clean_value(row) for row in records]


def _parse_csv_param(raw: str | None) -> list[str] | None:
    """parse optional comma-separated query parameter; '__none__' represents empty selection."""
    if raw is None:
        return None
    stripped = raw.strip()
    if stripped == "" or stripped == "__none__":
        return []
    return [item.strip() for item in stripped.split(",") if item.strip()]


def _filter_df(
    df: pd.DataFrame,
    start_period: str | None = None,
    end_period: str | None = None,
    business_lines: list[str] | None = None,
    currencies: list[str] | None = None,
) -> pd.DataFrame:
    """apply period, business line, and currency filters to a warehouse dataframe."""
    out = df
    if start_period is not None:
        out = out[out["period"] >= start_period]
    if end_period is not None:
        out = out[out["period"] <= end_period]
    if business_lines is not None:
        out = out[out["business_line"].isin(business_lines)]
    if currencies is not None:
        out = out[out["currency"].isin(currencies)]
    return out.copy()


def _statement_residuals(stmt_df: pd.DataFrame) -> dict[str, Any]:
    """compute live gaap identity residuals and pass status for a statement dataframe."""
    checks_series = {
        "gross_profit": (
            stmt_df["net_revenue_usd"] - stmt_df["cogs_usd"] - stmt_df["gross_profit_usd"]
        ),
        "total_opex": (
            stmt_df["sm_opex_usd"]
            + stmt_df["rd_opex_usd"]
            + stmt_df["ga_opex_usd"]
            - stmt_df["total_opex_usd"]
        ),
        "ebitda": stmt_df["gross_profit_usd"] - stmt_df["total_opex_usd"] - stmt_df["ebitda_usd"],
        "ebit": stmt_df["ebitda_usd"] - stmt_df["da_usd"] - stmt_df["ebit_usd"],
        "net_income": stmt_df["ebit_usd"] - stmt_df["taxes_usd"] - stmt_df["net_income_usd"],
        "nwc": stmt_df["ar_usd"] - stmt_df["ap_usd"] - stmt_df["nwc_usd"],
        "ocf": (
            stmt_df["net_income_usd"]
            + stmt_df["da_usd"]
            - stmt_df["change_in_nwc_usd"]
            - stmt_df["ocf_usd"]
        ),
        "fcf": stmt_df["ocf_usd"] - stmt_df["capex_usd"] - stmt_df["fcf_usd"],
        "cash_rollforward": (
            stmt_df["beginning_cash_usd"]
            + stmt_df["net_cash_flow_usd"]
            - stmt_df["ending_cash_usd"]
        ),
    }
    residuals = {
        name: float(np.max(np.abs(diff.to_numpy(dtype=float))))
        for name, diff in checks_series.items()
    }
    if len(stmt_df) > 1:
        continuity_err = float(
            np.max(
                np.abs(
                    stmt_df["beginning_cash_usd"].iloc[1:].to_numpy(dtype=float)
                    - stmt_df["ending_cash_usd"].iloc[:-1].to_numpy(dtype=float)
                )
            )
        )
    else:
        continuity_err = 0.0
    residuals["cash_continuity"] = continuity_err
    max_residual = max(residuals.values()) if residuals else 0.0

    passed = True
    error_message = ""
    try:
        validate_statement_identities(stmt_df, tol=RECON_TOL)
    except ValueError as exc:
        passed = False
        error_message = str(exc)

    return _clean_value(
        {
            "passed": passed,
            "tolerance": RECON_TOL,
            "max_residual": max_residual,
            "checks": residuals,
            "error": error_message,
        }
    )


def _resolve_assumptions(
    preset: str | None,
    payload: AssumptionsPayload | None,
) -> ForecastAssumptions:
    """build a ForecastAssumptions dataclass from optional preset and payload overrides."""
    if payload is not None:
        return ForecastAssumptions(**payload.model_dump())
    if preset is not None:
        if preset not in SCENARIO_PRESETS:
            raise HTTPException(
                status_code=422,
                detail=f"unknown scenario preset {preset!r}. valid: {list(SCENARIO_PRESETS)}",
            )
        return SCENARIO_PRESETS[preset]
    return ForecastAssumptions()


@app.get("/api/metadata")
def get_metadata() -> dict[str, Any]:
    """return available warehouse dimensions, default assumptions, presets, and audit status."""
    cache_key = ("metadata",)
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    data = store.get()
    grain: pd.DataFrame = data["monthly_grain"]
    nan_inf_audit: dict[str, int] = data["nan_inf_audit"]

    periods = sorted(grain["period"].unique().tolist())
    quarters = sorted(grain["quarter"].unique().tolist())
    business_lines = sorted(grain["business_line"].unique().tolist())

    # derive region/currency pairs dynamically from warehouse, preserving canonical display order
    region_pairs = (
        grain[["region", "currency"]].drop_duplicates().to_dict(orient="records")
    )
    preferred_order = [str(cfg["currency"]) for cfg in REGION_CONFIGS]
    order_map = {ccy: idx for idx, ccy in enumerate(preferred_order)}
    region_pairs.sort(key=lambda r: (order_map.get(str(r["currency"]), 999), str(r["currency"])))

    payload = _clean_value(
        {
            "periods": periods,
            "quarters": quarters,
            "business_lines": business_lines,
            "regions": region_pairs,
            "default_assumptions": asdict(ForecastAssumptions()),
            "scenario_presets": {
                name: asdict(cfg) for name, cfg in SCENARIO_PRESETS.items()
            },
            "mc_defaults": {
                "n_paths": DEFAULT_N_PATHS,
                "seed": DEFAULT_MC_SEED,
            },
            "warehouse_audit": {
                "passed": sum(nan_inf_audit.values()) == 0,
                "total_nan_inf": int(sum(nan_inf_audit.values())),
                "views": nan_inf_audit,
            },
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.get("/api/executive")
def get_executive(
    start_period: str | None = Query(default=None),
    end_period: str | None = Query(default=None),
    business_lines: str | None = Query(default=None),
    currencies: str | None = Query(default=None),
) -> dict[str, Any]:
    """return filtered gaap statements, executive kpis, and live identity residuals."""
    data = store.get()
    bl_list = _parse_csv_param(business_lines)
    ccy_list = _parse_csv_param(currencies)

    cache_key = (
        "executive",
        start_period,
        end_period,
        _norm_list_key(bl_list),
        _norm_list_key(ccy_list),
    )
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    filtered_actuals = _filter_df(
        data["actuals"],
        start_period=start_period,
        end_period=end_period,
        business_lines=bl_list,
        currencies=ccy_list,
    )
    filtered_grain = _filter_df(
        data["monthly_grain"],
        start_period=start_period,
        end_period=end_period,
        business_lines=bl_list,
        currencies=ccy_list,
    )

    if filtered_actuals.empty or filtered_grain.empty:
        return {
            "empty": True,
            "message": "No historical rows match the current filter selection.",
            "kpis": None,
            "reconciliation": None,
            "monthly_statements": [],
            "quarterly_statements": [],
            "segment_share": [],
            "quarterly_variance": [],
            "local_entities_count": 0,
        }

    monthly_stmt = build_monthly_statements(
        filtered_actuals,
        beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )
    quarterly_stmt = aggregate_quarterly_statements(monthly_stmt)

    total_act_rev = float(filtered_grain["a_net_revenue_usd"].sum())
    total_bud_rev = float(filtered_grain["b_net_revenue_usd"].sum())
    rev_var_usd = total_act_rev - total_bud_rev
    rev_var_pct = rev_var_usd / total_bud_rev if total_bud_rev > 0.0 else 0.0

    total_gp = float(monthly_stmt["gross_profit_usd"].sum())
    bud_gp = float(filtered_grain["b_gross_profit_usd"].sum())
    gp_var_pct = (total_gp - bud_gp) / bud_gp if bud_gp > 0.0 else 0.0
    gm_pct = total_gp / total_act_rev if total_act_rev > 0.0 else 0.0

    total_ebitda = float(monthly_stmt["ebitda_usd"].sum())
    ebitda_margin = total_ebitda / total_act_rev if total_act_rev > 0.0 else 0.0
    total_fcf = float(monthly_stmt["fcf_usd"].sum())
    fcf_conversion = total_fcf / total_ebitda if abs(total_ebitda) > 1e-9 else 0.0
    ending_cash = float(monthly_stmt["ending_cash_usd"].iloc[-1])

    # compute mom revenue growth from latest two monthly periods
    if len(monthly_stmt) >= 2:
        prev_rev = float(monthly_stmt["net_revenue_usd"].iloc[-2])
        last_rev = float(monthly_stmt["net_revenue_usd"].iloc[-1])
        mom_growth_pct = (last_rev - prev_rev) / prev_rev if prev_rev > 0.0 else 0.0
    else:
        mom_growth_pct = 0.0

    m_recon = _statement_residuals(monthly_stmt)
    q_recon = _statement_residuals(quarterly_stmt)
    nan_inf_total = int(sum(data["nan_inf_audit"].values()))

    # attach monthly budget revenue after reconciliation checks stay untouched
    monthly_budget_map = (
        filtered_grain.groupby("period")["b_net_revenue_usd"].sum().to_dict()
    )
    monthly_records = _df_to_records(monthly_stmt)
    for rec in monthly_records:
        p_key = str(rec.get("period", ""))
        rec["budget_net_revenue_usd"] = _clean_value(float(monthly_budget_map.get(p_key, 0.0)))

    # compute revenue share by business line sorted descending
    seg_grp = (
        filtered_grain.groupby("business_line", as_index=False)["a_net_revenue_usd"]
        .sum()
        .sort_values("a_net_revenue_usd", ascending=False)
    )
    segment_share = [
        {
            "segment": str(row["business_line"]),
            "revenue_usd": _clean_value(float(row["a_net_revenue_usd"])),
            "share_pct": _clean_value(
                float(row["a_net_revenue_usd"]) / total_act_rev if total_act_rev > 0.0 else 0.0
            ),
        }
        for _, row in seg_grp.iterrows()
    ]

    # compute latest up to 4 quarters of actual vs budget revenue variance
    q_grp = (
        filtered_grain.groupby("quarter", as_index=False)[
            ["a_net_revenue_usd", "b_net_revenue_usd"]
        ]
        .sum()
        .sort_values("quarter")
        .tail(4)
    )
    quarterly_variance = []
    for _, row in q_grp.iterrows():
        q_act = float(row["a_net_revenue_usd"])
        q_bud = float(row["b_net_revenue_usd"])
        q_name = str(row["quarter"])
        quarterly_variance.append(
            {
                "quarter": q_name,
                "label": q_name.split("-")[-1],
                "actual_usd": _clean_value(q_act),
                "budget_usd": _clean_value(q_bud),
                "variance_pct": _clean_value((q_act - q_bud) / q_bud if q_bud > 0.0 else 0.0),
            }
        )

    local_entities_count = int(
        filtered_grain[["region", "business_line"]].drop_duplicates().shape[0]
    )

    payload = _clean_value(
        {
            "empty": False,
            "kpis": {
                "net_revenue_usd": total_act_rev,
                "budget_revenue_usd": total_bud_rev,
                "revenue_variance_usd": rev_var_usd,
                "revenue_variance_pct": rev_var_pct,
                "mom_growth_pct": mom_growth_pct,
                "gross_profit_usd": total_gp,
                "gross_profit_variance_pct": gp_var_pct,
                "gross_margin_pct": gm_pct,
                "ebitda_usd": total_ebitda,
                "ebitda_margin_pct": ebitda_margin,
                "fcf_usd": total_fcf,
                "cash_conversion_ratio": fcf_conversion,
                "ending_cash_usd": ending_cash,
            },
            "reconciliation": {
                "passed": bool(m_recon["passed"] and q_recon["passed"] and nan_inf_total == 0),
                "tolerance": RECON_TOL,
                "max_residual": max(m_recon["max_residual"], q_recon["max_residual"]),
                "monthly": m_recon,
                "quarterly": q_recon,
                "warehouse_nan_inf": nan_inf_total,
            },
            "monthly_statements": monthly_records,
            "quarterly_statements": _df_to_records(quarterly_stmt),
            "segment_share": segment_share,
            "quarterly_variance": quarterly_variance,
            "local_entities_count": local_entities_count,
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.get("/api/variance")
def get_variance(
    start_period: str | None = Query(default=None),
    end_period: str | None = Query(default=None),
    business_lines: str | None = Query(default=None),
    currencies: str | None = Query(default=None),
    metric: Literal["revenue", "gross_profit"] = Query(default="revenue"),
) -> dict[str, Any]:
    """return filtered pvm + fx variance bridge, waterfall steps, and live reconciliation check."""
    data = store.get()
    bl_list = _parse_csv_param(business_lines)
    ccy_list = _parse_csv_param(currencies)

    cache_key = (
        "variance",
        start_period,
        end_period,
        _norm_list_key(bl_list),
        _norm_list_key(ccy_list),
        metric,
    )
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    filtered_grain = _filter_df(
        data["monthly_grain"],
        start_period=start_period,
        end_period=end_period,
        business_lines=bl_list,
        currencies=ccy_list,
    )

    if filtered_grain.empty:
        return {
            "empty": True,
            "message": "No rows match the current filter selection for variance bridge.",
            "metric": metric,
            "reconciliation": None,
            "summary": None,
            "waterfall": [],
            "by_business_line": [],
            "by_currency": [],
            "grain": [],
        }

    bridge_df = compute_pvm_fx_bridge(filtered_grain, metric=metric, tol=RECON_TOL)
    summary_df = summarize_bridge(bridge_df)
    summary_row = summary_df.iloc[0]
    waterfall_df = build_waterfall_table(bridge_df)
    by_bl = summarize_bridge(bridge_df, group_by=["business_line"])
    by_ccy = summarize_bridge(bridge_df, group_by=["currency"])

    max_grain_err = float(np.max(np.abs(bridge_df["reconciliation_diff_usd"])))
    summary_err = abs(float(summary_row["reconciliation_diff_usd"]))
    max_err = max(max_grain_err, summary_err)

    payload = _clean_value(
        {
            "empty": False,
            "metric": metric,
            "reconciliation": {
                "passed": max_err <= RECON_TOL,
                "tolerance": RECON_TOL,
                "max_grain_residual": max_grain_err,
                "summary_residual": summary_err,
                "max_residual": max_err,
            },
            "summary": _df_to_records(summary_df)[0],
            "waterfall": _df_to_records(waterfall_df),
            "by_business_line": _df_to_records(by_bl),
            "by_currency": _df_to_records(by_ccy),
            "grain": _df_to_records(bridge_df),
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.post("/api/forecast")
def post_forecast(req: ForecastRequest) -> dict[str, Any]:
    """run driver-based forecast anchored on full 24-month history of selected segments."""
    data = store.get()
    assumptions = _resolve_assumptions(req.preset, req.assumptions)
    bl_key = _norm_list_key(req.business_lines)
    ccy_key = _norm_list_key(req.currencies)
    cache_key = ("forecast", bl_key, ccy_key, _assumptions_key(assumptions))
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    # anchor forward projection on full 24-month history of selected segments
    base_actuals = _filter_df(
        data["actuals"],
        business_lines=req.business_lines,
        currencies=req.currencies,
    )

    if base_actuals.empty:
        return {
            "empty": True,
            "message": "Select at least one business line and one region to run forecast.",
            "assumptions": None,
            "kpis": None,
            "reconciliation": None,
            "monthly_statement": [],
            "scenario_comparison": [],
        }

    _, forecast_stmt = run_driver_forecast(
        base_actuals,
        assumptions=assumptions,
        historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )

    # cache scenario comparison and trailing history separately for faster slider drags
    aux_key = (bl_key, ccy_key, assumptions.horizon_months)
    aux = _forecast_aux_cache.get(aux_key)
    if aux is None:
        scenario_comp = run_scenario_comparison(
            base_actuals,
            horizon_months=assumptions.horizon_months,
            historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
        )
        hist_monthly = build_monthly_statements(
            base_actuals,
            beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
        )
        aux = (scenario_comp, hist_monthly)
        _forecast_aux_cache.set(aux_key, aux)
    scenario_comp, hist_monthly = aux
    trailing_n = min(len(hist_monthly), assumptions.horizon_months)
    trailing_hist = hist_monthly.iloc[-trailing_n:]
    scale_factor = assumptions.horizon_months / max(trailing_n, 1)

    cum_rev = float(forecast_stmt["net_revenue_usd"].sum())
    cum_ebitda = float(forecast_stmt["ebitda_usd"].sum())
    cum_fcf = float(forecast_stmt["fcf_usd"].sum())
    end_cash = float(forecast_stmt["ending_cash_usd"].iloc[-1])
    opening_cash = float(forecast_stmt["beginning_cash_usd"].iloc[0])

    hist_rev_eq = float(trailing_hist["net_revenue_usd"].sum()) * scale_factor
    hist_ebitda_eq = float(trailing_hist["ebitda_usd"].sum()) * scale_factor
    hist_fcf_eq = float(trailing_hist["fcf_usd"].sum()) * scale_factor

    recon = _statement_residuals(forecast_stmt)

    payload = _clean_value(
        {
            "empty": False,
            "assumptions": asdict(assumptions),
            "kpis": {
                "horizon_months": assumptions.horizon_months,
                "cumulative_revenue_usd": cum_rev,
                "revenue_vs_trailing_pct": (
                    (cum_rev - hist_rev_eq) / hist_rev_eq if hist_rev_eq > 0.0 else 0.0
                ),
                "cumulative_ebitda_usd": cum_ebitda,
                "ebitda_margin_pct": cum_ebitda / cum_rev if cum_rev > 0.0 else 0.0,
                "ebitda_vs_trailing_pct": (
                    (cum_ebitda - hist_ebitda_eq) / abs(hist_ebitda_eq)
                    if abs(hist_ebitda_eq) > 1e-9
                    else 0.0
                ),
                "cumulative_fcf_usd": cum_fcf,
                "fcf_vs_trailing_pct": (
                    (cum_fcf - hist_fcf_eq) / abs(hist_fcf_eq)
                    if abs(hist_fcf_eq) > 1e-9
                    else 0.0
                ),
                "opening_cash_usd": opening_cash,
                "ending_cash_usd": end_cash,
                "cash_change_pct": (
                    (end_cash - opening_cash) / opening_cash if opening_cash > 0.0 else 0.0
                ),
            },
            "reconciliation": recon,
            "monthly_statement": _df_to_records(forecast_stmt),
            "scenario_comparison": _df_to_records(scenario_comp),
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.post("/api/monte-carlo")
def post_monte_carlo(req: MonteCarloRequest) -> dict[str, Any]:
    """run correlated cholesky monte carlo simulation and oat tornado sensitivity."""
    data = store.get()
    assumptions = _resolve_assumptions(None, req.assumptions)
    cache_key = (
        "monte_carlo",
        _norm_list_key(req.business_lines),
        _norm_list_key(req.currencies),
        _assumptions_key(assumptions),
        req.n_paths,
        req.seed,
        req.tornado_target,
    )
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    base_actuals = _filter_df(
        data["actuals"],
        business_lines=req.business_lines,
        currencies=req.currencies,
    )

    if base_actuals.empty:
        return {
            "empty": True,
            "message": "Select at least one business line and one region to run simulation.",
            "summary": None,
            "bands": [],
            "tornado": [],
            "tornado_target": req.tornado_target,
        }

    _, det_stmt = run_driver_forecast(
        base_actuals,
        assumptions=assumptions,
        historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )
    mc_res = run_monte_carlo(
        base_actuals,
        assumptions=assumptions,
        n_paths=req.n_paths,
        seed=req.seed,
        historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )
    tornado_df = run_tornado_sensitivity(
        base_actuals,
        base_assumptions=assumptions,
        target=req.tornado_target,
        historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )

    # attach deterministic forecast line alongside p10/p50/p90 bands for chart overlay
    bands = mc_res.bands_df.copy()
    bands["rev_det_usd"] = det_stmt["net_revenue_usd"].to_numpy(dtype=float)
    bands["ebitda_det_usd"] = det_stmt["ebitda_usd"].to_numpy(dtype=float)
    bands["fcf_det_usd"] = det_stmt["fcf_usd"].to_numpy(dtype=float)
    bands["cash_det_usd"] = det_stmt["ending_cash_usd"].to_numpy(dtype=float)

    payload = _clean_value(
        {
            "empty": False,
            "summary": mc_res.summary,
            "bands": _df_to_records(bands),
            "tornado": _df_to_records(tornado_df),
            "tornado_target": req.tornado_target,
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.get("/api/unit-economics")
def get_unit_economics(
    start_period: str | None = Query(default=None),
    end_period: str | None = Query(default=None),
    business_lines: str | None = Query(default=None),
    currencies: str | None = Query(default=None),
) -> dict[str, Any]:
    """return filtered operational driver kpis, ltv/cac trend, and segment summary."""
    data = store.get()
    bl_list = _parse_csv_param(business_lines)
    ccy_list = _parse_csv_param(currencies)

    cache_key = (
        "unit_economics",
        start_period,
        end_period,
        _norm_list_key(bl_list),
        _norm_list_key(ccy_list),
    )
    cached = response_cache.get(cache_key)
    if cached is not None:
        return cached

    filtered_kpis = _filter_df(
        data["driver_kpis"],
        start_period=start_period,
        end_period=end_period,
        business_lines=bl_list,
        currencies=ccy_list,
    )

    if filtered_kpis.empty:
        return {
            "empty": True,
            "message": "No driver KPI rows match the current filter selection.",
            "latest_period": None,
            "kpis": None,
            "ltv_cac_trend": [],
            "segment_summary": [],
            "rows": [],
        }

    latest_p = str(filtered_kpis["period"].max())
    latest = filtered_kpis[filtered_kpis["period"] == latest_p]
    weights = latest["a_active_users"].to_numpy(dtype=float)
    total_users = float(np.sum(weights))

    w_arpu = float(np.average(latest["a_arpu_usd"], weights=weights)) if total_users > 0 else 0.0
    w_take = float(np.average(latest["a_take_rate"], weights=weights)) if total_users > 0 else 0.0
    w_churn = float(np.average(latest["a_churn_rate"], weights=weights)) if total_users > 0 else 0.0
    w_ltv_cac = (
        float(np.average(latest["a_ltv_to_cac"], weights=weights)) if total_users > 0 else 0.0
    )

    # build pivoted monthly ltv/cac trend by business line for clean frontend plotting
    tmp = filtered_kpis.copy()
    tmp["w_ltv_cac"] = tmp["a_ltv_to_cac"] * tmp["a_active_users"]
    grouped = (
        tmp.groupby(["period", "month_date", "business_line"], as_index=False)
        .agg(w_ltv_cac=("w_ltv_cac", "sum"), active_users=("a_active_users", "sum"))
        .sort_values("month_date")
    )
    grouped["ltv_to_cac"] = grouped["w_ltv_cac"] / grouped["active_users"].clip(lower=1.0)
    pivoted = (
        grouped.pivot(index="period", columns="business_line", values="ltv_to_cac")
        .reset_index()
        .sort_values("period")
    )
    pivoted.columns.name = None

    seg_summary = (
        filtered_kpis.groupby(["business_line", "region", "currency"], as_index=False)
        .agg(
            avg_active_users=("a_active_users", "mean"),
            actual_arpu_usd=("a_arpu_usd", "mean"),
            budget_arpu_usd=("b_arpu_usd", "mean"),
            actual_take_rate=("a_take_rate", "mean"),
            actual_churn_rate=("a_churn_rate", "mean"),
            actual_cac_usd=("a_cac_usd", "mean"),
            actual_ltv_proxy_usd=("a_ltv_proxy_usd", "mean"),
            actual_ltv_to_cac=("a_ltv_to_cac", "mean"),
        )
        .sort_values(["business_line", "currency"])
        .reset_index(drop=True)
    )

    payload = _clean_value(
        {
            "empty": False,
            "latest_period": latest_p,
            "kpis": {
                "active_users": total_users,
                "weighted_arpu_usd": w_arpu,
                "weighted_take_rate": w_take,
                "weighted_churn_rate": w_churn,
                "weighted_ltv_to_cac": w_ltv_cac,
            },
            "ltv_cac_trend": _df_to_records(pivoted),
            "segment_summary": _df_to_records(seg_summary),
            "rows": _df_to_records(filtered_kpis),
        }
    )
    response_cache.set(cache_key, payload)
    return payload


@app.get("/health")
def health_check() -> dict[str, str]:
    """lightweight liveness endpoint for docker and render health checks."""
    return {"status": "ok"}


# serve built react/vite bundle when frontend/dist exists (single-container deployment)
FRONTEND_DIST_DIR = Path(__file__).resolve().parent / "frontend" / "dist"
FRONTEND_INDEX = FRONTEND_DIST_DIR / "index.html"

if FRONTEND_INDEX.is_file():
    if (FRONTEND_DIST_DIR / "assets").is_dir():
        app.mount(
            "/assets",
            StaticFiles(directory=FRONTEND_DIST_DIR / "assets"),
            name="frontend-assets",
        )
    if (FRONTEND_DIST_DIR / "bg").is_dir():
        app.mount(
            "/bg",
            StaticFiles(directory=FRONTEND_DIST_DIR / "bg"),
            name="frontend-bg",
        )

    @app.get("/", include_in_schema=False)
    def serve_frontend_root() -> FileResponse:
        """serve compiled spa index page at root."""
        return FileResponse(FRONTEND_INDEX)

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend_spa(full_path: str) -> FileResponse:
        """fallback to index.html for non-api spa routes."""
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="api endpoint not found")
        return FileResponse(FRONTEND_INDEX)
