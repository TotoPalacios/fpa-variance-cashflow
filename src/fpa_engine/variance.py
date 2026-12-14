"""exact pvm and fx variance decomposition engine for revenue and gross profit."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
import pandas as pd

VALID_METRICS = ("revenue", "gross_profit")


def compute_pvm_fx_bridge(
    grain_df: pd.DataFrame,
    metric: str = "revenue",
    periods: Sequence[str] | None = None,
    quarters: Sequence[str] | None = None,
    business_lines: Sequence[str] | None = None,
    currencies: Sequence[str] | None = None,
    tol: float = 1e-6,
) -> pd.DataFrame:
    """decompose actual vs budget variance into volume, mix, price/take-rate, and fx effects.

    for each grain i within month t:
        q_tot_b = sum_i(q_ib), q_tot_a = sum_i(q_ia)
        s_ib = q_ib / q_tot_b, q_tilde_i = q_tot_a * s_ib
        budget_i = q_ib * p_ib * e_ib
        volume_i = (q_tilde_i - q_ib) * p_ib * e_ib
        mix_i = (q_ia - q_tilde_i) * p_ib * e_ib
        price_i = q_ia * (p_ia - p_ib) * e_ib
        fx_i = q_ia * p_ia * (e_ia - e_ib)
        actual_i = q_ia * p_ia * e_ia
    """
    if metric not in VALID_METRICS:
        raise ValueError(f"metric must be one of {VALID_METRICS}, got {metric!r}")

    df = grain_df.copy()
    if periods is not None:
        df = df[df["period"].isin(periods)]
    if quarters is not None:
        df = df[df["quarter"].isin(quarters)]
    if business_lines is not None:
        df = df[df["business_line"].isin(business_lines)]
    if currencies is not None:
        df = df[df["currency"].isin(currencies)]

    if df.empty:
        raise ValueError("no rows remain after applying variance bridge filters.")

    # compute usd-per-local translation rates so volume, mix, and price stay in constant currency
    e_b = 1.0 / df["b_fx_rate_local_per_usd"].to_numpy(dtype=float)
    e_a = 1.0 / df["a_fx_rate_local_per_usd"].to_numpy(dtype=float)

    q_b = df["b_tx_volume"].to_numpy(dtype=float)
    q_a = df["a_tx_volume"].to_numpy(dtype=float)

    if metric == "revenue":
        p_b = (
            df["b_avg_ticket_local"].to_numpy(dtype=float)
            * df["b_take_rate"].to_numpy(dtype=float)
        )
        p_a = (
            df["a_avg_ticket_local"].to_numpy(dtype=float)
            * df["a_take_rate"].to_numpy(dtype=float)
        )
        stored_b = df["b_net_revenue_usd"].to_numpy(dtype=float)
        stored_a = df["a_net_revenue_usd"].to_numpy(dtype=float)
    else:
        p_b = (
            df["b_avg_ticket_local"].to_numpy(dtype=float)
            * df["b_take_rate"].to_numpy(dtype=float)
            * (1.0 - df["b_cogs_pct"].to_numpy(dtype=float))
        )
        p_a = (
            df["a_avg_ticket_local"].to_numpy(dtype=float)
            * df["a_take_rate"].to_numpy(dtype=float)
            * (1.0 - df["a_cogs_pct"].to_numpy(dtype=float))
        )
        stored_b = df["b_gross_profit_usd"].to_numpy(dtype=float)
        stored_a = df["a_gross_profit_usd"].to_numpy(dtype=float)

    # compute monthly volume totals so multi-period aggregations remain strictly time-additive
    q_tot_b = df.groupby("period")["b_tx_volume"].transform("sum").to_numpy(dtype=float)
    q_tot_a = df.groupby("period")["a_tx_volume"].transform("sum").to_numpy(dtype=float)

    s_b = np.where(q_tot_b > 0.0, q_b / q_tot_b, 0.0)
    q_tilde = q_tot_a * s_b

    budget_usd = q_b * p_b * e_b
    volume_effect = (q_tilde - q_b) * p_b * e_b
    mix_effect = (q_a - q_tilde) * p_b * e_b
    price_effect = q_a * (p_a - p_b) * e_b
    fx_effect = q_a * p_a * (e_a - e_b)
    actual_usd = q_a * p_a * e_a

    # verify driver-derived budget and actual match stored warehouse figures within tolerance
    if np.max(np.abs(budget_usd - stored_b)) > tol or np.max(np.abs(actual_usd - stored_a)) > tol:
        raise ValueError(
            "stored usd figures diverge from driver product beyond tolerance. "
            "regenerate parquet datasets."
        )

    reconstructed = budget_usd + volume_effect + mix_effect + price_effect + fx_effect
    reconciliation_diff = reconstructed - actual_usd
    max_err = float(np.max(np.abs(reconciliation_diff)))
    if max_err > tol:
        raise ValueError(f"pvm+fx bridge failed reconciliation: max error {max_err:.3e} > {tol}")

    result = pd.DataFrame(
        {
            "period": df["period"].to_numpy(),
            "month_date": df["month_date"].to_numpy(),
            "quarter": df["quarter"].to_numpy(),
            "business_line": df["business_line"].to_numpy(),
            "region": df["region"].to_numpy(),
            "currency": df["currency"].to_numpy(),
            "metric": metric,
            "budget_usd": budget_usd,
            "volume_effect_usd": volume_effect,
            "mix_effect_usd": mix_effect,
            "price_effect_usd": price_effect,
            "fx_effect_usd": fx_effect,
            "actual_usd": actual_usd,
            "total_variance_usd": actual_usd - budget_usd,
            "reconciliation_diff_usd": reconciliation_diff,
        }
    )
    return result.sort_values(["month_date", "business_line", "currency"]).reset_index(drop=True)


def summarize_bridge(
    bridge_df: pd.DataFrame,
    group_by: Sequence[str] | None = None,
) -> pd.DataFrame:
    """aggregate grain-level pvm+fx bridge totals overall or by specified dimensions."""
    value_cols = [
        "budget_usd",
        "volume_effect_usd",
        "mix_effect_usd",
        "price_effect_usd",
        "fx_effect_usd",
        "actual_usd",
        "total_variance_usd",
    ]

    if not group_by:
        totals = bridge_df[value_cols].sum().to_frame().T
    else:
        totals = (
            bridge_df.groupby(list(group_by), as_index=False, sort=True)[value_cols].sum()
        )

    reconstructed = (
        totals["budget_usd"]
        + totals["volume_effect_usd"]
        + totals["mix_effect_usd"]
        + totals["price_effect_usd"]
        + totals["fx_effect_usd"]
    )
    totals["reconciliation_diff_usd"] = reconstructed - totals["actual_usd"]
    return totals


def build_waterfall_table(bridge_df: pd.DataFrame) -> pd.DataFrame:
    """construct a 6-step waterfall dataframe ready for plotly waterfall charts."""
    summary = summarize_bridge(bridge_df).iloc[0]
    return pd.DataFrame(
        {
            "step": [
                "Budget",
                "Volume",
                "Mix",
                "Price / Take-Rate",
                "FX",
                "Actual",
            ],
            "amount_usd": [
                float(summary["budget_usd"]),
                float(summary["volume_effect_usd"]),
                float(summary["mix_effect_usd"]),
                float(summary["price_effect_usd"]),
                float(summary["fx_effect_usd"]),
                float(summary["actual_usd"]),
            ],
            "measure": [
                "absolute",
                "relative",
                "relative",
                "relative",
                "relative",
                "total",
            ],
        }
    )
