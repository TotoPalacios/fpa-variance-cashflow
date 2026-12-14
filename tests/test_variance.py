"""tests for exact pvm and fx variance decomposition."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from fpa_engine.variance import (
    build_waterfall_table,
    compute_pvm_fx_bridge,
    summarize_bridge,
)


@pytest.mark.parametrize("metric", ["revenue", "gross_profit"])
def test_pvm_fx_exact_reconciliation_full_grain_and_summaries(
    monthly_grain_df: pd.DataFrame,
    metric: str,
) -> None:
    """verify budget + volume + mix + price + fx == actual within 1e-6 at all granularities."""
    bridge = compute_pvm_fx_bridge(monthly_grain_df, metric=metric, tol=1e-6)
    assert len(bridge) == len(monthly_grain_df)
    assert float(np.max(np.abs(bridge["reconciliation_diff_usd"]))) <= 1e-6

    num_df = bridge.select_dtypes(include=[np.number])
    assert not np.isnan(num_df.to_numpy()).any()
    assert not np.isinf(num_df.to_numpy()).any()

    for group_cols in (None, ["period"], ["quarter"], ["business_line"], ["currency"]):
        summary = summarize_bridge(bridge, group_by=group_cols)
        assert float(np.max(np.abs(summary["reconciliation_diff_usd"]))) <= 1e-6


def test_fx_effect_is_zero_for_usd_currency(monthly_grain_df: pd.DataFrame) -> None:
    """verify usd rows have zero fx translation variance."""
    bridge = compute_pvm_fx_bridge(monthly_grain_df, metric="revenue")
    usd_rows = bridge[bridge["currency"] == "USD"]
    assert float(np.max(np.abs(usd_rows["fx_effect_usd"]))) == 0.0


def test_mix_effect_is_zero_for_single_homogeneous_grain(monthly_grain_df: pd.DataFrame) -> None:
    """verify a single business_line and currency slice has identically zero mix variance."""
    bridge = compute_pvm_fx_bridge(
        monthly_grain_df,
        metric="revenue",
        business_lines=["Marketplace"],
        currencies=["BRL"],
    )
    assert float(np.max(np.abs(bridge["mix_effect_usd"]))) <= 1e-12
    assert float(np.max(np.abs(bridge["reconciliation_diff_usd"]))) <= 1e-6


def test_multi_period_bridge_is_strictly_time_additive(monthly_grain_df: pd.DataFrame) -> None:
    """verify summing monthly bridges in q4 equals the filtered q4 summary."""
    q4_periods = ["2026-10", "2026-11", "2026-12"]
    q4_bridge = compute_pvm_fx_bridge(monthly_grain_df, metric="gross_profit", quarters=["2026-Q4"])
    q4_summary = summarize_bridge(q4_bridge).iloc[0]

    effect_cols = [
        "volume_effect_usd",
        "mix_effect_usd",
        "price_effect_usd",
        "fx_effect_usd",
    ]
    monthly_sum = pd.Series(0.0, index=effect_cols)
    for p in q4_periods:
        m_bridge = compute_pvm_fx_bridge(monthly_grain_df, metric="gross_profit", periods=[p])
        m_sum = summarize_bridge(m_bridge).iloc[0]
        for col in monthly_sum.index:
            monthly_sum[col] += float(m_sum[col])

    for col in monthly_sum.index:
        assert abs(float(q4_summary[col]) - float(monthly_sum[col])) <= 1e-6


def test_waterfall_table_and_validation_errors(monthly_grain_df: pd.DataFrame) -> None:
    """verify 6-step waterfall table structure and defensive error handling."""
    bridge = compute_pvm_fx_bridge(monthly_grain_df, metric="revenue")
    wf = build_waterfall_table(bridge)
    assert list(wf["step"]) == [
        "Budget",
        "Volume",
        "Mix",
        "Price / Take-Rate",
        "FX",
        "Actual",
    ]
    recon = wf.loc[wf["step"] != "Actual", "amount_usd"].sum()
    actual = float(wf.loc[wf["step"] == "Actual", "amount_usd"].iloc[0])
    assert abs(recon - actual) <= 1e-6

    with pytest.raises(ValueError, match="metric must be one of"):
        compute_pvm_fx_bridge(monthly_grain_df, metric="ebitda")

    with pytest.raises(ValueError, match="no rows remain"):
        compute_pvm_fx_bridge(monthly_grain_df, periods=["1999-01"])
