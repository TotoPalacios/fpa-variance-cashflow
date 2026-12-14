"""tests for us gaap financial statements, working capital signs, and cash roll-forward."""

from __future__ import annotations

import numpy as np
import pandas as pd

from fpa_engine.statements import (
    DEFAULT_BEGINNING_CASH_USD,
    aggregate_quarterly_statements,
    build_monthly_statements,
    validate_statement_identities,
)


def test_monthly_and_quarterly_gaap_identities(actuals_df: pd.DataFrame) -> None:
    """verify monthly and quarterly statements satisfy all gaap accounting identities."""
    monthly = build_monthly_statements(actuals_df, beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD)
    assert len(monthly) == 24
    validate_statement_identities(monthly, tol=1e-6)

    quarterly = aggregate_quarterly_statements(monthly)
    assert len(quarterly) == 8
    validate_statement_identities(quarterly, tol=1e-6)

    # verify cumulative cash flow matches ending minus beginning cash across full 24 months
    total_fcf = float(monthly["fcf_usd"].sum())
    assert abs(
        (DEFAULT_BEGINNING_CASH_USD + total_fcf) - float(monthly["ending_cash_usd"].iloc[-1])
    ) <= 1e-6
    assert abs(
        float(quarterly["ending_cash_usd"].iloc[-1]) - float(monthly["ending_cash_usd"].iloc[-1])
    ) <= 1e-6


def test_working_capital_cash_flow_signs(actuals_df: pd.DataFrame) -> None:
    """verify higher dso reduces fcf (outflow) and higher dpo increases fcf (inflow)."""
    base_stmt = build_monthly_statements(actuals_df)

    # raise dso starting in month 2 to trigger an explicit ar increase vs opening nwc
    higher_dso_df = actuals_df.copy()
    first_period = str(higher_dso_df["period"].min())
    higher_dso_df.loc[higher_dso_df["period"] != first_period, "dso_days"] += 10.0
    dso_stmt = build_monthly_statements(higher_dso_df)
    assert float(dso_stmt["ar_usd"].iloc[-1]) > float(base_stmt["ar_usd"].iloc[-1])
    assert float(dso_stmt["fcf_usd"].sum()) < float(base_stmt["fcf_usd"].sum())

    # raise dpo starting in month 2 to trigger an explicit ap increase vs opening nwc
    higher_dpo_df = actuals_df.copy()
    higher_dpo_df.loc[higher_dpo_df["period"] != first_period, "dpo_days"] += 10.0
    dpo_stmt = build_monthly_statements(higher_dpo_df)
    assert float(dpo_stmt["ap_usd"].iloc[-1]) > float(base_stmt["ap_usd"].iloc[-1])
    assert float(dpo_stmt["fcf_usd"].sum()) > float(base_stmt["fcf_usd"].sum())


def test_taxes_floor_at_zero_on_negative_ebit(actuals_df: pd.DataFrame) -> None:
    """verify negative ebit produces zero income tax expense rather than a cash refund."""
    loss_df = actuals_df.copy()
    loss_df["ga_opex_usd"] = loss_df["net_revenue_usd"] * 2.0
    stmt = build_monthly_statements(loss_df)
    assert bool((stmt["ebit_usd"] < 0.0).all())
    assert float(np.max(np.abs(stmt["taxes_usd"]))) == 0.0
    validate_statement_identities(stmt, tol=1e-6)
