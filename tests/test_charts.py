"""tests for plotly figure builders and streamlit dashboard smoke execution."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import pytest
from streamlit.testing.v1 import AppTest

from fpa_engine.charts import (
    MC_METRIC_CONFIG,
    build_monte_carlo_fan_chart,
    build_pnl_fcf_trend,
    build_pvm_fx_waterfall,
    build_scenario_comparison_chart,
    build_tornado_chart,
    build_unit_economics_chart,
)
from fpa_engine.forecast import (
    ForecastAssumptions,
    run_driver_forecast,
    run_scenario_comparison,
)
from fpa_engine.monte_carlo import (
    DEFAULT_MC_SEED,
    run_monte_carlo,
    run_tornado_sensitivity,
)
from fpa_engine.statements import (
    aggregate_quarterly_statements,
    build_monthly_statements,
)
from fpa_engine.variance import compute_pvm_fx_bridge
from fpa_engine.warehouse import FPAWarehouse


def _assert_clean_figure(fig: go.Figure, min_traces: int = 1) -> None:
    """verify figure is non-empty and contains zero nan or infinite numeric trace values."""
    assert isinstance(fig, go.Figure)
    assert len(fig.data) >= min_traces
    for trace in fig.data:
        for attr in ("x", "y"):
            vals = getattr(trace, attr, None)
            if vals is None:
                continue
            arr = np.asarray(vals)
            if np.issubdtype(arr.dtype, np.number):
                assert not np.isnan(arr).any(), f"nan found in trace {trace.name!r} {attr}"
                assert not np.isinf(arr).any(), f"inf found in trace {trace.name!r} {attr}"


@pytest.mark.parametrize("metric", ["revenue", "gross_profit"])
def test_pvm_fx_waterfall_chart(monthly_grain_df: pd.DataFrame, metric: str) -> None:
    """verify waterfall builder produces a valid 6-step waterfall trace."""
    bridge = compute_pvm_fx_bridge(monthly_grain_df, metric=metric)
    label = "Net Revenue" if metric == "revenue" else "Gross Profit"
    fig = build_pvm_fx_waterfall(bridge, metric_label=label)
    _assert_clean_figure(fig, min_traces=1)
    assert isinstance(fig.data[0], go.Waterfall)
    assert len(fig.data[0].x) == 6


@pytest.mark.parametrize("cadence", ["monthly", "quarterly"])
def test_pnl_fcf_trend_chart(actuals_df: pd.DataFrame, cadence: str) -> None:
    """verify monthly and quarterly p&l + fcf trend charts contain all 4 expected traces."""
    monthly = build_monthly_statements(actuals_df)
    stmt = monthly if cadence == "monthly" else aggregate_quarterly_statements(monthly)
    fig = build_pnl_fcf_trend(stmt, cadence=cadence)
    _assert_clean_figure(fig, min_traces=4)
    trace_names = {t.name for t in fig.data}
    assert trace_names == {"Net Revenue", "EBITDA", "Free Cash Flow", "EBITDA Margin %"}

    with pytest.raises(ValueError, match="cadence must be"):
        build_pnl_fcf_trend(stmt, cadence="weekly")


def test_scenario_comparison_chart(actuals_df: pd.DataFrame) -> None:
    """verify scenario comparison grouped bar chart renders base, upside, and downside."""
    comp = run_scenario_comparison(actuals_df, horizon_months=18)
    fig = build_scenario_comparison_chart(comp)
    _assert_clean_figure(fig, min_traces=3)
    assert {t.name for t in fig.data} == {"Base", "Upside", "Downside"}


@pytest.mark.parametrize("metric", list(MC_METRIC_CONFIG.keys()))
def test_monte_carlo_fan_chart(actuals_df: pd.DataFrame, metric: str) -> None:
    """verify monte carlo fan charts render p10/p50/p90 bands and optional deterministic line."""
    cfg = ForecastAssumptions(horizon_months=12)
    _, det_stmt = run_driver_forecast(actuals_df, assumptions=cfg)
    mc_res = run_monte_carlo(actuals_df, assumptions=cfg, n_paths=300, seed=DEFAULT_MC_SEED)

    det_col_map = {
        "revenue": "net_revenue_usd",
        "ebitda": "ebitda_usd",
        "fcf": "fcf_usd",
        "cash": "ending_cash_usd",
    }
    fig = build_monte_carlo_fan_chart(
        mc_res.bands_df,
        metric=metric,
        deterministic_series=det_stmt[det_col_map[metric]],
    )
    _assert_clean_figure(fig, min_traces=4)
    assert {t.name for t in fig.data} == {
        "P90 (Upside)",
        "P10 (Downside)",
        "P50 (Median)",
        "Deterministic Forecast",
    }

    with pytest.raises(ValueError, match="metric must be one of"):
        build_monte_carlo_fan_chart(mc_res.bands_df, metric="invalid_metric")


@pytest.mark.parametrize("target", ["fcf", "ebitda"])
def test_tornado_chart(actuals_df: pd.DataFrame, target: str) -> None:
    """verify tornado chart has downside/upside bars with highest-spread driver on top."""
    tornado_df = run_tornado_sensitivity(actuals_df, target=target)
    fig = build_tornado_chart(tornado_df, target_label=target.upper())
    _assert_clean_figure(fig, min_traces=2)
    assert {t.name for t in fig.data} == {"Downside Impact", "Upside Impact"}
    # plotly renders the last y entry at the top of a horizontal bar chart
    assert fig.data[0].y[-1] == tornado_df.iloc[0]["driver"]


def test_unit_economics_chart(warehouse: FPAWarehouse) -> None:
    """verify unit economics ltv/cac chart renders one series per business line."""
    kpis = warehouse.get_driver_kpis()
    fig = build_unit_economics_chart(kpis)
    _assert_clean_figure(fig, min_traces=3)
    assert {t.name for t in fig.data} == {"Marketplace", "Merchant Services", "Payments"}


def test_streamlit_app_smoke() -> None:
    """verify app.py executes end-to-end via streamlit apptest without exceptions."""
    app_path = Path(__file__).resolve().parent.parent / "app.py"
    at = AppTest.from_file(str(app_path), default_timeout=30)
    at.run()
    assert not at.exception
    assert len(at.tabs) == 5
    assert len(at.success) >= 3
