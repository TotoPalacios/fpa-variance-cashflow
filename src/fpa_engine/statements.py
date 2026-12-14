"""us gaap-aligned monthly and quarterly p&l, working capital, and cash flow statements."""

from __future__ import annotations

import numpy as np
import pandas as pd

DEFAULT_BEGINNING_CASH_USD = 150_000_000.0


def build_monthly_statements(
    grain_df: pd.DataFrame,
    beginning_cash_usd: float = DEFAULT_BEGINNING_CASH_USD,
    opening_nwc_usd: float | None = None,
    validate: bool = True,
) -> pd.DataFrame:
    """build consolidated monthly gaap p&l, working capital, and cash flow statement."""
    df = grain_df.copy()
    month_dt = pd.to_datetime(df["month_date"])
    df["month_date"] = month_dt
    days_in_month = month_dt.dt.days_in_month.astype(float)

    # compute grain-level opex, ebit, taxes, and working capital before consolidating
    df["total_opex_usd"] = df["sm_opex_usd"] + df["rd_opex_usd"] + df["ga_opex_usd"]
    df["ebitda_usd"] = df["gross_profit_usd"] - df["total_opex_usd"]
    df["ebit_usd"] = df["ebitda_usd"] - df["da_usd"]
    # floor taxes at zero so operating losses do not generate instant cash tax refunds
    df["taxes_usd"] = np.maximum(0.0, df["ebit_usd"].to_numpy(dtype=float)) * df[
        "tax_rate"
    ].to_numpy(dtype=float)
    df["net_income_usd"] = df["ebit_usd"] - df["taxes_usd"]

    # grain-level ar and ap preserve segment revenue and cost weighting of dso and dpo
    df["ar_usd"] = df["net_revenue_usd"] * (df["dso_days"] / days_in_month)
    df["ap_usd"] = (df["cogs_usd"] + df["total_opex_usd"]) * (df["dpo_days"] / days_in_month)

    sum_cols = [
        "gmv_usd",
        "net_revenue_usd",
        "cogs_usd",
        "gross_profit_usd",
        "sm_opex_usd",
        "rd_opex_usd",
        "ga_opex_usd",
        "total_opex_usd",
        "ebitda_usd",
        "da_usd",
        "ebit_usd",
        "taxes_usd",
        "net_income_usd",
        "capex_usd",
        "ar_usd",
        "ap_usd",
    ]
    monthly = (
        df.groupby(["period", "month_date", "quarter"], as_index=False)[sum_cols]
        .sum()
        .sort_values("month_date")
        .reset_index(drop=True)
    )

    m_days = monthly["month_date"].dt.days_in_month.astype(float)
    monthly["gross_margin_pct"] = np.where(
        monthly["net_revenue_usd"] > 0.0,
        monthly["gross_profit_usd"] / monthly["net_revenue_usd"],
        0.0,
    )
    monthly["ebitda_margin_pct"] = np.where(
        monthly["net_revenue_usd"] > 0.0,
        monthly["ebitda_usd"] / monthly["net_revenue_usd"],
        0.0,
    )
    monthly["net_margin_pct"] = np.where(
        monthly["net_revenue_usd"] > 0.0,
        monthly["net_income_usd"] / monthly["net_revenue_usd"],
        0.0,
    )
    monthly["effective_tax_rate"] = np.where(
        monthly["ebit_usd"] > 0.0,
        monthly["taxes_usd"] / monthly["ebit_usd"],
        0.0,
    )

    monthly["dso_days_implied"] = np.where(
        monthly["net_revenue_usd"] > 0.0,
        (monthly["ar_usd"] / monthly["net_revenue_usd"]) * m_days,
        0.0,
    )
    total_cost_base = monthly["cogs_usd"] + monthly["total_opex_usd"]
    monthly["dpo_days_implied"] = np.where(
        total_cost_base > 0.0,
        (monthly["ap_usd"] / total_cost_base) * m_days,
        0.0,
    )

    # working capital roll-forward: increase in nwc is a cash outflow
    monthly["nwc_usd"] = monthly["ar_usd"] - monthly["ap_usd"]
    prior_nwc = monthly["nwc_usd"].shift(1)
    prior_nwc.iloc[0] = (
        float(monthly["nwc_usd"].iloc[0]) if opening_nwc_usd is None else float(opening_nwc_usd)
    )
    monthly["change_in_nwc_usd"] = monthly["nwc_usd"] - prior_nwc

    # cash flow waterfall and balance roll-forward
    monthly["ocf_usd"] = (
        monthly["net_income_usd"] + monthly["da_usd"] - monthly["change_in_nwc_usd"]
    )
    monthly["fcf_usd"] = monthly["ocf_usd"] - monthly["capex_usd"]
    monthly["net_cash_flow_usd"] = monthly["fcf_usd"]
    monthly["cash_conversion_ratio"] = np.where(
        np.abs(monthly["ebitda_usd"]) > 1e-9,
        monthly["fcf_usd"] / monthly["ebitda_usd"],
        0.0,
    )

    monthly["ending_cash_usd"] = float(beginning_cash_usd) + monthly["net_cash_flow_usd"].cumsum()
    monthly["beginning_cash_usd"] = monthly["ending_cash_usd"] - monthly["net_cash_flow_usd"]

    if validate:
        validate_statement_identities(monthly)

    return monthly


def aggregate_quarterly_statements(
    monthly_df: pd.DataFrame,
    validate: bool = True,
) -> pd.DataFrame:
    """aggregate monthly statements to quarterly gaap statements preserving cash roll-forward."""
    df = monthly_df.sort_values("month_date").reset_index(drop=True)

    # sum flow items across months; take opening cash from first month and stocks from last month
    agg_spec: dict[str, str] = {
        "month_date": "last",
        "gmv_usd": "sum",
        "net_revenue_usd": "sum",
        "cogs_usd": "sum",
        "gross_profit_usd": "sum",
        "sm_opex_usd": "sum",
        "rd_opex_usd": "sum",
        "ga_opex_usd": "sum",
        "total_opex_usd": "sum",
        "ebitda_usd": "sum",
        "da_usd": "sum",
        "ebit_usd": "sum",
        "taxes_usd": "sum",
        "net_income_usd": "sum",
        "ar_usd": "last",
        "ap_usd": "last",
        "nwc_usd": "last",
        "change_in_nwc_usd": "sum",
        "ocf_usd": "sum",
        "capex_usd": "sum",
        "fcf_usd": "sum",
        "net_cash_flow_usd": "sum",
        "beginning_cash_usd": "first",
        "ending_cash_usd": "last",
    }
    quarterly = (
        df.groupby("quarter", as_index=False, sort=False)
        .agg(agg_spec)
        .sort_values("month_date")
        .reset_index(drop=True)
    )

    quarterly["gross_margin_pct"] = np.where(
        quarterly["net_revenue_usd"] > 0.0,
        quarterly["gross_profit_usd"] / quarterly["net_revenue_usd"],
        0.0,
    )
    quarterly["ebitda_margin_pct"] = np.where(
        quarterly["net_revenue_usd"] > 0.0,
        quarterly["ebitda_usd"] / quarterly["net_revenue_usd"],
        0.0,
    )
    quarterly["net_margin_pct"] = np.where(
        quarterly["net_revenue_usd"] > 0.0,
        quarterly["net_income_usd"] / quarterly["net_revenue_usd"],
        0.0,
    )
    quarterly["effective_tax_rate"] = np.where(
        quarterly["ebit_usd"] > 0.0,
        quarterly["taxes_usd"] / quarterly["ebit_usd"],
        0.0,
    )
    quarterly["cash_conversion_ratio"] = np.where(
        np.abs(quarterly["ebitda_usd"]) > 1e-9,
        quarterly["fcf_usd"] / quarterly["ebitda_usd"],
        0.0,
    )

    if validate:
        validate_statement_identities(quarterly)

    return quarterly


def validate_statement_identities(stmt_df: pd.DataFrame, tol: float = 1e-6) -> None:
    """assert all gaap p&l, working capital, and cash roll-forward accounting identities."""
    num_df = stmt_df.select_dtypes(include=[np.number])
    if np.isnan(num_df.to_numpy()).any() or np.isinf(num_df.to_numpy()).any():
        raise ValueError("financial statement contains nan or infinite values.")

    checks = {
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

    for name, diff in checks.items():
        max_err = float(np.max(np.abs(diff.to_numpy(dtype=float))))
        if max_err > tol:
            raise ValueError(
                f"accounting identity {name!r} failed: max error {max_err:.3e} > {tol}"
            )

    # verify inter-period cash continuity
    if len(stmt_df) > 1:
        continuity_err = float(
            np.max(
                np.abs(
                    stmt_df["beginning_cash_usd"].iloc[1:].to_numpy(dtype=float)
                    - stmt_df["ending_cash_usd"].iloc[:-1].to_numpy(dtype=float)
                )
            )
        )
        if continuity_err > tol:
            raise ValueError(
                f"inter-period cash continuity failed: max error {continuity_err:.3e} > {tol}"
            )
