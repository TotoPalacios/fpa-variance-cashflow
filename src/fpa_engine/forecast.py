"""driver-based 12 to 24 month financial forecast connected to gaap statements."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from fpa_engine.data_gen import _seasonal_multiplier
from fpa_engine.statements import (
    DEFAULT_BEGINNING_CASH_USD,
    build_monthly_statements,
)


@dataclass(frozen=True)
class ForecastAssumptions:
    """configurable operational and macro driver assumptions for forward projections."""

    horizon_months: int = 18
    take_rate_bps_delta: float = 0.0
    churn_bps_delta: float = 0.0
    cac_pct_delta: float = 0.0
    dso_days_delta: float = 0.0
    dpo_days_delta: float = 0.0
    fx_shock_pct: float = 0.0
    volume_growth_annual: float = 0.18
    cogs_bps_delta: float = 0.0
    opex_growth_annual: float = 0.10


SCENARIO_PRESETS: dict[str, ForecastAssumptions] = {
    "Base": ForecastAssumptions(
        horizon_months=18,
        take_rate_bps_delta=0.0,
        churn_bps_delta=0.0,
        cac_pct_delta=0.0,
        dso_days_delta=0.0,
        dpo_days_delta=0.0,
        fx_shock_pct=0.0,
        volume_growth_annual=0.18,
        cogs_bps_delta=0.0,
        opex_growth_annual=0.10,
    ),
    "Upside": ForecastAssumptions(
        horizon_months=18,
        take_rate_bps_delta=20.0,
        churn_bps_delta=-40.0,
        cac_pct_delta=-0.10,
        dso_days_delta=-3.0,
        dpo_days_delta=3.0,
        fx_shock_pct=-0.05,
        volume_growth_annual=0.25,
        cogs_bps_delta=-100.0,
        opex_growth_annual=0.09,
    ),
    "Downside": ForecastAssumptions(
        horizon_months=18,
        take_rate_bps_delta=-25.0,
        churn_bps_delta=60.0,
        cac_pct_delta=0.15,
        dso_days_delta=6.0,
        dpo_days_delta=-3.0,
        fx_shock_pct=0.12,
        volume_growth_annual=0.08,
        cogs_bps_delta=150.0,
        opex_growth_annual=0.12,
    ),
}


def build_forecast_grain(
    actuals_df: pd.DataFrame,
    assumptions: ForecastAssumptions | None = None,
) -> pd.DataFrame:
    """project grain-level operational drivers and p&l lines forward from final actual month."""
    cfg = assumptions or ForecastAssumptions()
    if cfg.horizon_months < 1:
        raise ValueError(f"horizon_months must be >= 1, got {cfg.horizon_months}")

    df = actuals_df.copy()
    df["month_date"] = pd.to_datetime(df["month_date"])
    last_date = df["month_date"].max()
    last_month_df = df[df["month_date"] == last_date].copy()
    last_season = _seasonal_multiplier(int(last_date.month))

    future_dates = pd.date_range(
        start=last_date + pd.offsets.MonthBegin(1),
        periods=cfg.horizon_months,
        freq="MS",
    )

    monthly_org_growth = (1.0 + cfg.volume_growth_annual) ** (1.0 / 12.0) - 1.0
    rows: list[dict[str, object]] = []

    for _, base_row in last_month_df.iterrows():
        bl = str(base_row["business_line"])
        region = str(base_row["region"])
        ccy = str(base_row["currency"])
        tax_rate = float(base_row["tax_rate"])

        base_users = float(base_row["active_users"])
        base_churn = float(base_row["churn_rate"])
        base_cac = float(base_row["cac_usd"])
        base_tx_vol = float(base_row["tx_volume"])
        # remove seasonality from final actual month before applying forecast seasonality
        deseason_tx_per_user = (base_tx_vol / max(base_users, 1.0)) / last_season
        base_ticket_local = float(base_row["avg_ticket_local"])
        base_take_rate = float(base_row["take_rate"])
        base_fx = float(base_row["fx_rate_local_per_usd"])
        base_cogs_pct = float(base_row["cogs_pct"])
        base_sm = float(base_row["sm_opex_usd"])
        base_rd = float(base_row["rd_opex_usd"])
        base_ga = float(base_row["ga_opex_usd"])
        base_da = float(base_row["da_usd"])
        base_capex = float(base_row["capex_usd"])
        base_dso = float(base_row["dso_days"])
        base_dpo = float(base_row["dpo_days"])

        adj_churn = float(np.clip(base_churn + cfg.churn_bps_delta / 10_000.0, 0.005, 0.25))
        adj_cac = float(max(5.0, base_cac * (1.0 + cfg.cac_pct_delta)))
        adj_take_rate = float(
            np.clip(base_take_rate + cfg.take_rate_bps_delta / 10_000.0, 0.005, 0.35)
        )
        adj_cogs_pct = float(
            np.clip(base_cogs_pct + cfg.cogs_bps_delta / 10_000.0, 0.05, 0.85)
        )
        adj_dso = float(np.clip(base_dso + cfg.dso_days_delta, 5.0, 90.0))
        adj_dpo = float(np.clip(base_dpo + cfg.dpo_days_delta, 10.0, 90.0))

        # gross acquisition rate matches baseline net growth when churn delta is zero
        gross_acq_rate = max(0.0, monthly_org_growth + base_churn)
        base_acq_spend = max(base_users * gross_acq_rate * base_cac, 1.0)
        prev_users = base_users

        for step_idx, dt in enumerate(future_dates, start=1):
            period_str = dt.strftime("%Y-%m")
            quarter_str = f"{dt.year}-Q{(dt.month - 1) // 3 + 1}"
            season = _seasonal_multiplier(int(dt.month))

            acquired_users = prev_users * gross_acq_rate
            churned_users = prev_users * adj_churn
            active_users = max(100.0, prev_users - churned_users + acquired_users)

            tx_volume = active_users * deseason_tx_per_user * season
            avg_ticket_local = base_ticket_local * ((1.0 + 0.0015) ** step_idx)
            fx_rate = (
                1.0
                if ccy == "USD"
                else max(0.1, base_fx * (1.0 + cfg.fx_shock_pct) * ((1.0 + 0.0015) ** step_idx))
            )

            gmv_local = tx_volume * avg_ticket_local
            gmv_usd = gmv_local / fx_rate
            net_rev_local = gmv_local * adj_take_rate
            net_rev_usd = net_rev_local / fx_rate
            cogs_usd = net_rev_usd * adj_cogs_pct
            gross_profit_usd = net_rev_usd - cogs_usd

            opex_scale = (1.0 + cfg.opex_growth_annual) ** (step_idx / 12.0)
            acq_spend_ratio = (acquired_users * adj_cac) / base_acq_spend
            # blend fixed brand marketing with performance acquisition spend tied to cac
            sm_opex_usd = base_sm * (0.45 * opex_scale + 0.55 * acq_spend_ratio)
            rd_opex_usd = base_rd * opex_scale
            ga_opex_usd = base_ga * opex_scale
            da_usd = base_da * ((1.0 + cfg.opex_growth_annual * 0.8) ** (step_idx / 12.0))
            capex_usd = base_capex * ((1.0 + cfg.volume_growth_annual * 0.5) ** (step_idx / 12.0))

            rows.append(
                {
                    "period": period_str,
                    "month_date": dt,
                    "quarter": quarter_str,
                    "business_line": bl,
                    "region": region,
                    "currency": ccy,
                    "scenario": "Forecast",
                    "active_users": float(active_users),
                    "churn_rate": adj_churn,
                    "cac_usd": adj_cac,
                    "tx_volume": float(tx_volume),
                    "avg_ticket_local": float(avg_ticket_local),
                    "take_rate": adj_take_rate,
                    "fx_rate_local_per_usd": float(fx_rate),
                    "cogs_pct": adj_cogs_pct,
                    "gmv_local": float(gmv_local),
                    "gmv_usd": float(gmv_usd),
                    "net_revenue_local": float(net_rev_local),
                    "net_revenue_usd": float(net_rev_usd),
                    "cogs_usd": float(cogs_usd),
                    "gross_profit_usd": float(gross_profit_usd),
                    "sm_opex_usd": float(sm_opex_usd),
                    "rd_opex_usd": float(rd_opex_usd),
                    "ga_opex_usd": float(ga_opex_usd),
                    "da_usd": float(da_usd),
                    "capex_usd": float(capex_usd),
                    "dso_days": adj_dso,
                    "dpo_days": adj_dpo,
                    "tax_rate": tax_rate,
                }
            )
            prev_users = active_users

    return pd.DataFrame(rows)


def run_driver_forecast(
    actuals_df: pd.DataFrame,
    assumptions: ForecastAssumptions | None = None,
    historical_beginning_cash_usd: float = DEFAULT_BEGINNING_CASH_USD,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """run end-to-end driver forecast and return (forecast_grain_df, forecast_monthly_stmt_df)."""
    hist_monthly = build_monthly_statements(
        actuals_df,
        beginning_cash_usd=historical_beginning_cash_usd,
    )
    opening_cash = float(hist_monthly["ending_cash_usd"].iloc[-1])
    opening_nwc = float(hist_monthly["nwc_usd"].iloc[-1])

    forecast_grain = build_forecast_grain(actuals_df, assumptions=assumptions)
    forecast_monthly = build_monthly_statements(
        forecast_grain,
        beginning_cash_usd=opening_cash,
        opening_nwc_usd=opening_nwc,
    )
    return forecast_grain, forecast_monthly


def run_scenario_comparison(
    actuals_df: pd.DataFrame,
    horizon_months: int = 18,
    historical_beginning_cash_usd: float = DEFAULT_BEGINNING_CASH_USD,
) -> pd.DataFrame:
    """compare base, upside, and downside scenarios on cumulative revenue, ebitda, fcf, and cash."""
    records: list[dict[str, object]] = []
    for name, preset in SCENARIO_PRESETS.items():
        cfg = ForecastAssumptions(
            horizon_months=horizon_months,
            take_rate_bps_delta=preset.take_rate_bps_delta,
            churn_bps_delta=preset.churn_bps_delta,
            cac_pct_delta=preset.cac_pct_delta,
            dso_days_delta=preset.dso_days_delta,
            dpo_days_delta=preset.dpo_days_delta,
            fx_shock_pct=preset.fx_shock_pct,
            volume_growth_annual=preset.volume_growth_annual,
            cogs_bps_delta=preset.cogs_bps_delta,
            opex_growth_annual=preset.opex_growth_annual,
        )
        _, stmt = run_driver_forecast(
            actuals_df,
            assumptions=cfg,
            historical_beginning_cash_usd=historical_beginning_cash_usd,
        )
        cum_rev = float(stmt["net_revenue_usd"].sum())
        cum_ebitda = float(stmt["ebitda_usd"].sum())
        cum_fcf = float(stmt["fcf_usd"].sum())
        end_cash = float(stmt["ending_cash_usd"].iloc[-1])
        records.append(
            {
                "scenario": name,
                "cumulative_revenue_usd": cum_rev,
                "cumulative_ebitda_usd": cum_ebitda,
                "ebitda_margin_pct": cum_ebitda / cum_rev if cum_rev > 0.0 else 0.0,
                "cumulative_fcf_usd": cum_fcf,
                "cash_conversion_ratio": cum_fcf / cum_ebitda if abs(cum_ebitda) > 1e-9 else 0.0,
                "ending_cash_usd": end_cash,
            }
        )
    return pd.DataFrame(records)
