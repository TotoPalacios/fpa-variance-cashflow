"""deterministic generator for 24 months of multi-region fintech and e-commerce fpa data."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

DEFAULT_SEED = 42
MONTHS_HISTORY = 24
START_PERIOD = "2025-01-01"

BUSINESS_LINES = ("Marketplace", "Payments", "Merchant Services")
REGION_CONFIGS = (
    {"region": "US", "currency": "USD", "base_fx": 1.0, "fx_vol": 0.0, "tax_rate": 0.21},
    {
        "region": "Argentina",
        "currency": "ARS",
        "base_fx": 1050.0,
        "fx_vol": 0.055,
        "tax_rate": 0.35,
    },
    {"region": "Brazil", "currency": "BRL", "base_fx": 5.15, "fx_vol": 0.035, "tax_rate": 0.34},
    {"region": "Mexico", "currency": "MXN", "base_fx": 17.50, "fx_vol": 0.025, "tax_rate": 0.30},
)


@dataclass(frozen=True)
class SegmentBaseline:
    """baseline unit economics and operational parameters per business line."""

    base_users: float
    tx_per_user: float
    avg_ticket_usd: float
    take_rate: float
    cogs_pct: float
    churn_rate: float
    cac_usd: float
    sm_pct_rev: float
    rd_pct_rev: float
    ga_pct_rev: float
    da_pct_rev: float
    capex_pct_rev: float
    dso_days: float
    dpo_days: float
    monthly_growth: float


SEGMENT_BASELINES: dict[str, SegmentBaseline] = {
    "Marketplace": SegmentBaseline(
        base_users=180_000.0,
        tx_per_user=2.4,
        avg_ticket_usd=62.0,
        take_rate=0.115,
        cogs_pct=0.22,
        churn_rate=0.038,
        cac_usd=28.0,
        sm_pct_rev=0.21,
        rd_pct_rev=0.14,
        ga_pct_rev=0.09,
        da_pct_rev=0.035,
        capex_pct_rev=0.04,
        dso_days=24.0,
        dpo_days=46.0,
        monthly_growth=0.018,
    ),
    "Payments": SegmentBaseline(
        base_users=95_000.0,
        tx_per_user=18.0,
        avg_ticket_usd=44.0,
        take_rate=0.026,
        cogs_pct=0.38,
        churn_rate=0.024,
        cac_usd=65.0,
        sm_pct_rev=0.16,
        rd_pct_rev=0.15,
        ga_pct_rev=0.08,
        da_pct_rev=0.04,
        capex_pct_rev=0.045,
        dso_days=18.0,
        dpo_days=34.0,
        monthly_growth=0.022,
    ),
    "Merchant Services": SegmentBaseline(
        base_users=42_000.0,
        tx_per_user=8.5,
        avg_ticket_usd=115.0,
        take_rate=0.042,
        cogs_pct=0.28,
        churn_rate=0.021,
        cac_usd=145.0,
        sm_pct_rev=0.18,
        rd_pct_rev=0.16,
        ga_pct_rev=0.10,
        da_pct_rev=0.045,
        capex_pct_rev=0.055,
        dso_days=36.0,
        dpo_days=40.0,
        monthly_growth=0.020,
    ),
}

REGION_SCALE: dict[str, float] = {
    "US": 1.00,
    "Argentina": 0.25,
    "Brazil": 0.62,
    "Mexico": 0.38,
}


def _seasonal_multiplier(month_num: int) -> float:
    """compute deterministic retail and payments seasonality factor by calendar month."""
    seasonality = {
        1: 0.94,
        2: 0.92,
        3: 0.97,
        4: 0.98,
        5: 1.01,
        6: 1.00,
        7: 0.99,
        8: 1.01,
        9: 1.02,
        10: 1.04,
        11: 1.12,
        12: 1.18,
    }
    return seasonality[month_num]


def generate_historical_datasets(
    n_months: int = MONTHS_HISTORY,
    start_period: str = START_PERIOD,
    seed: int = DEFAULT_SEED,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """generate deterministic 24-month actuals and budget dataframes at grain level."""
    rng = np.random.default_rng(seed)
    dates = pd.date_range(start=start_period, periods=n_months, freq="MS")

    # generate shared macro fx paths so all business lines in a currency see identical fx rates
    fx_budget_paths: dict[str, np.ndarray] = {}
    fx_actual_paths: dict[str, np.ndarray] = {}
    for cfg in REGION_CONFIGS:
        ccy = str(cfg["currency"])
        cfg_base_fx = float(cfg["base_fx"])
        vol = float(cfg["fx_vol"])
        if ccy == "USD":
            fx_budget_paths[ccy] = np.ones(n_months, dtype=float)
            fx_actual_paths[ccy] = np.ones(n_months, dtype=float)
        else:
            # budget assumes gentle linear drift; actuals include correlated macro shocks
            budget_drift = np.linspace(0.0, 0.03, n_months)
            fx_budget_paths[ccy] = cfg_base_fx * (1.0 + budget_drift)
            shocks = rng.normal(loc=0.002, scale=vol, size=n_months)
            cumulative_shock = np.clip(np.cumsum(shocks) * 0.45, -0.15, 0.22)
            fx_actual_paths[ccy] = cfg_base_fx * (1.0 + budget_drift + cumulative_shock)

    budget_rows: list[dict[str, object]] = []
    actual_rows: list[dict[str, object]] = []

    for m_idx, dt in enumerate(dates):
        period_str = dt.strftime("%Y-%m")
        quarter_str = f"{dt.year}-Q{(dt.month - 1) // 3 + 1}"
        season = _seasonal_multiplier(dt.month)

        for bl in BUSINESS_LINES:
            base = SEGMENT_BASELINES[bl]
            for cfg in REGION_CONFIGS:
                region = str(cfg["region"])
                ccy = str(cfg["currency"])
                region_base_fx = float(cfg["base_fx"])
                tax_rate = float(cfg["tax_rate"])
                scale = REGION_SCALE[region]

                growth_factor = (1.0 + base.monthly_growth) ** m_idx
                b_fx = float(round(float(fx_budget_paths[ccy][m_idx]), 6))
                a_fx = float(round(float(fx_actual_paths[ccy][m_idx]), 6))

                # budget drivers rounded prior to deriving financial outputs
                b_users = float(round(base.base_users * scale * growth_factor, 2))
                b_tx_vol = float(round(b_users * base.tx_per_user * season, 2))
                b_avg_ticket_local = float(
                    round((base.avg_ticket_usd * region_base_fx) * (1.0 + 0.0015 * m_idx), 6)
                )
                b_take_rate = float(round(base.take_rate, 6))
                b_cogs_pct = float(round(base.cogs_pct, 6))
                b_churn = float(round(base.churn_rate, 6))
                b_cac = float(round(base.cac_usd, 4))
                b_dso = float(round(base.dso_days, 2))
                b_dpo = float(round(base.dpo_days, 2))

                # actual driver realizations with realistic operational variances
                vol_mean = 0.012 if bl == "Marketplace" else -0.005
                vol_noise = float(rng.normal(loc=vol_mean, scale=0.025))
                user_noise = float(rng.normal(loc=0.008, scale=0.015))
                ticket_noise = float(rng.normal(loc=0.005, scale=0.018))
                take_rate_shift = float(
                    rng.normal(loc=-0.0012 if bl == "Payments" else 0.0008, scale=0.0009)
                )
                cogs_shift = float(rng.normal(loc=0.004, scale=0.008))

                a_users = float(round(max(100.0, b_users * (1.0 + user_noise)), 2))
                a_tx_vol = float(round(max(100.0, b_tx_vol * (1.0 + vol_noise)), 2))
                a_avg_ticket_local = float(
                    round(max(1.0, b_avg_ticket_local * (1.0 + ticket_noise)), 6)
                )
                a_take_rate = float(
                    round(float(np.clip(b_take_rate + take_rate_shift, 0.005, 0.35)), 6)
                )
                a_cogs_pct = float(
                    round(float(np.clip(b_cogs_pct + cogs_shift, 0.05, 0.80)), 6)
                )
                a_churn = float(
                    round(float(np.clip(b_churn + rng.normal(0.001, 0.003), 0.005, 0.15)), 6)
                )
                a_cac = float(round(max(5.0, b_cac * float(1.0 + rng.normal(0.02, 0.04))), 4))
                a_dso = float(
                    round(float(np.clip(b_dso + rng.normal(1.2, 2.0), 5.0, 90.0)), 2)
                )
                a_dpo = float(
                    round(float(np.clip(b_dpo + rng.normal(-0.5, 2.0), 10.0, 90.0)), 2)
                )

                scenario_records = (
                    (
                        "Budget",
                        budget_rows,
                        b_users,
                        b_tx_vol,
                        b_avg_ticket_local,
                        b_take_rate,
                        b_fx,
                        b_cogs_pct,
                        b_churn,
                        b_cac,
                        b_dso,
                        b_dpo,
                    ),
                    (
                        "Actual",
                        actual_rows,
                        a_users,
                        a_tx_vol,
                        a_avg_ticket_local,
                        a_take_rate,
                        a_fx,
                        a_cogs_pct,
                        a_churn,
                        a_cac,
                        a_dso,
                        a_dpo,
                    ),
                )
                for (
                    scenario,
                    rows,
                    users,
                    tx_vol,
                    ticket_loc,
                    take_r,
                    fx,
                    cogs_p,
                    churn,
                    cac,
                    dso,
                    dpo,
                ) in scenario_records:
                    gmv_local = tx_vol * ticket_loc
                    gmv_usd = gmv_local / fx
                    net_rev_local = gmv_local * take_r
                    net_rev_usd = net_rev_local / fx
                    cogs_usd = net_rev_usd * cogs_p
                    gross_profit_usd = net_rev_usd - cogs_usd

                    # opex, d&a, and capex scale with planned revenue plus execution noise
                    opex_mult = (
                        1.0 if scenario == "Budget" else float(1.0 + rng.normal(0.01, 0.025))
                    )
                    rev_anchor = (b_tx_vol * b_avg_ticket_local * b_take_rate) / b_fx
                    sm_opex_usd = rev_anchor * base.sm_pct_rev * opex_mult
                    rd_opex_usd = rev_anchor * base.rd_pct_rev * (
                        1.0 if scenario == "Budget" else float(1.0 + rng.normal(0.005, 0.015))
                    )
                    ga_opex_usd = rev_anchor * base.ga_pct_rev * (
                        1.0 if scenario == "Budget" else float(1.0 + rng.normal(0.002, 0.012))
                    )
                    da_usd = rev_anchor * base.da_pct_rev
                    capex_usd = rev_anchor * base.capex_pct_rev * (
                        1.0 if scenario == "Budget" else float(1.0 + rng.normal(0.0, 0.04))
                    )

                    rows.append(
                        {
                            "period": period_str,
                            "month_date": dt.strftime("%Y-%m-%d"),
                            "quarter": quarter_str,
                            "business_line": bl,
                            "region": region,
                            "currency": ccy,
                            "scenario": scenario,
                            "active_users": users,
                            "churn_rate": churn,
                            "cac_usd": cac,
                            "tx_volume": tx_vol,
                            "avg_ticket_local": ticket_loc,
                            "take_rate": take_r,
                            "fx_rate_local_per_usd": fx,
                            "cogs_pct": cogs_p,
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
                            "dso_days": dso,
                            "dpo_days": dpo,
                            "tax_rate": float(tax_rate),
                        }
                    )

    actuals_df = pd.DataFrame(actual_rows)
    budget_df = pd.DataFrame(budget_rows)
    return actuals_df, budget_df


def generate_and_save(
    output_dir: Path | str = "data",
    n_months: int = MONTHS_HISTORY,
    seed: int = DEFAULT_SEED,
) -> tuple[Path, Path]:
    """generate actuals and budget datasets and persist them as parquet files."""
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    actuals_df, budget_df = generate_historical_datasets(n_months=n_months, seed=seed)

    actuals_path = out_path / "actuals.parquet"
    budget_path = out_path / "budget.parquet"

    actuals_df.to_parquet(actuals_path, index=False, engine="pyarrow")
    budget_df.to_parquet(budget_path, index=False, engine="pyarrow")
    return actuals_path, budget_path


if __name__ == "__main__":
    a_path, b_path = generate_and_save()
    print(f"generated {a_path} and {b_path}")
