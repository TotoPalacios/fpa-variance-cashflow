"""tests for deterministic data generation and duckdb warehouse marts."""

from __future__ import annotations

import numpy as np
import pandas as pd

from fpa_engine.data_gen import (
    BUSINESS_LINES,
    DEFAULT_SEED,
    MONTHS_HISTORY,
    REGION_CONFIGS,
    SEGMENT_BASELINES,
    generate_historical_datasets,
)
from fpa_engine.warehouse import FPAWarehouse


def test_data_generation_determinism() -> None:
    """verify repeated runs with the same seed produce identical dataframes."""
    a1, b1 = generate_historical_datasets(seed=DEFAULT_SEED)
    a2, b2 = generate_historical_datasets(seed=DEFAULT_SEED)
    pd.testing.assert_frame_equal(a1, a2)
    pd.testing.assert_frame_equal(b1, b2)


def test_grain_dimensions_and_regional_ticket_baselines(budget_df: pd.DataFrame) -> None:
    """verify 24x3x3 grain and realistic regional usd-equivalent ticket baselines."""
    expected_rows = MONTHS_HISTORY * len(BUSINESS_LINES) * len(REGION_CONFIGS)
    assert len(budget_df) == expected_rows
    assert set(budget_df["business_line"]) == set(BUSINESS_LINES)
    assert set(budget_df["currency"]) == {"USD", "BRL", "MXN", "ARS"}

    # verify implied usd ticket stays close to baseline across all regions (no stale fx leak)
    implied_usd = budget_df["avg_ticket_local"] / budget_df["fx_rate_local_per_usd"]
    check_df = budget_df.assign(implied_usd=implied_usd)
    for bl, baseline in SEGMENT_BASELINES.items():
        seg_means = (
            check_df[check_df["business_line"] == bl]
            .groupby("region")["implied_usd"]
            .mean()
        )
        for region, mean_ticket in seg_means.items():
            assert abs(mean_ticket - baseline.avg_ticket_usd) / baseline.avg_ticket_usd < 0.05, (
                f"region {region} {bl} implied ticket {mean_ticket:.2f} diverged from "
                f"{baseline.avg_ticket_usd:.2f}"
            )


def test_driver_to_financial_output_precision(
    actuals_df: pd.DataFrame,
    budget_df: pd.DataFrame,
) -> None:
    """verify stored revenue and gross profit match exact stored driver products within 1e-6."""
    for df in (actuals_df, budget_df):
        recomp_rev = (
            df["tx_volume"] * df["avg_ticket_local"] * df["take_rate"]
        ) / df["fx_rate_local_per_usd"]
        recomp_gp = recomp_rev * (1.0 - df["cogs_pct"])
        assert float(np.max(np.abs(df["net_revenue_usd"] - recomp_rev))) <= 1e-6
        assert float(np.max(np.abs(df["gross_profit_usd"] - recomp_gp))) <= 1e-6


def test_warehouse_marts_zero_nan_or_inf(warehouse: FPAWarehouse) -> None:
    """verify all duckdb marts are queryable with zero nan, null, or infinite values."""
    issues = warehouse.validate_no_nan_or_inf()
    assert issues == {
        "v_actuals": 0,
        "v_budget": 0,
        "mart_monthly_grain": 0,
        "mart_consolidated_monthly": 0,
        "mart_driver_kpis": 0,
    }
    assert len(warehouse.get_monthly_grain()) == 288
    assert len(warehouse.get_consolidated_monthly()) == 24
    assert len(warehouse.get_driver_kpis()) == 288
