"""tests for driver-based forecast, cholesky monte carlo simulation, and tornado sensitivity."""

from __future__ import annotations

import numpy as np
import pandas as pd

from fpa_engine.forecast import (
    ForecastAssumptions,
    run_driver_forecast,
    run_scenario_comparison,
)
from fpa_engine.monte_carlo import (
    DEFAULT_MC_SEED,
    cholesky_psd,
    run_monte_carlo,
    run_tornado_sensitivity,
)
from fpa_engine.statements import (
    DEFAULT_BEGINNING_CASH_USD,
    build_monthly_statements,
    validate_statement_identities,
)


def test_driver_forecast_continuity_and_directional_economics(actuals_df: pd.DataFrame) -> None:
    """verify forecast handoff continuity, gaap identities, and economic driver signs."""
    hist_stmt = build_monthly_statements(actuals_df, beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD)
    base_cfg = ForecastAssumptions(horizon_months=18)
    _, base_stmt = run_driver_forecast(actuals_df, assumptions=base_cfg)

    assert len(base_stmt) == 18
    validate_statement_identities(base_stmt, tol=1e-6)
    # seamless cash handoff from final historical month to first forecast month
    assert (
        abs(
            float(base_stmt["beginning_cash_usd"].iloc[0])
            - float(hist_stmt["ending_cash_usd"].iloc[-1])
        )
        <= 1e-6
    )

    # higher take rate boosts revenue and ebitda
    _, high_tr = run_driver_forecast(
        actuals_df,
        assumptions=ForecastAssumptions(horizon_months=18, take_rate_bps_delta=30.0),
    )
    assert float(high_tr["net_revenue_usd"].sum()) > float(base_stmt["net_revenue_usd"].sum())
    assert float(high_tr["ebitda_usd"].sum()) > float(base_stmt["ebitda_usd"].sum())

    # higher churn reduces revenue; higher cac reduces ebitda; higher dso reduces fcf only
    _, high_churn = run_driver_forecast(
        actuals_df,
        assumptions=ForecastAssumptions(horizon_months=18, churn_bps_delta=80.0),
    )
    assert float(high_churn["net_revenue_usd"].sum()) < float(base_stmt["net_revenue_usd"].sum())

    _, high_cac = run_driver_forecast(
        actuals_df,
        assumptions=ForecastAssumptions(horizon_months=18, cac_pct_delta=0.20),
    )
    assert float(high_cac["ebitda_usd"].sum()) < float(base_stmt["ebitda_usd"].sum())

    _, high_dso = run_driver_forecast(
        actuals_df,
        assumptions=ForecastAssumptions(horizon_months=18, dso_days_delta=8.0),
    )
    assert abs(float(high_dso["ebitda_usd"].sum()) - float(base_stmt["ebitda_usd"].sum())) <= 1e-6
    assert float(high_dso["fcf_usd"].sum()) < float(base_stmt["fcf_usd"].sum())

    # local currency depreciation lowers usd translated revenue
    _, fx_dep = run_driver_forecast(
        actuals_df,
        assumptions=ForecastAssumptions(horizon_months=18, fx_shock_pct=0.15),
    )
    assert float(fx_dep["net_revenue_usd"].sum()) < float(base_stmt["net_revenue_usd"].sum())


def test_scenario_comparison_ordering(actuals_df: pd.DataFrame) -> None:
    """verify upside > base > downside across revenue, ebitda, fcf, and ending cash."""
    comp = run_scenario_comparison(actuals_df, horizon_months=18).set_index("scenario")
    for col in (
        "cumulative_revenue_usd",
        "cumulative_ebitda_usd",
        "cumulative_fcf_usd",
        "ending_cash_usd",
    ):
        assert float(comp.loc["Upside", col]) > float(comp.loc["Base", col])
        assert float(comp.loc["Base", col]) > float(comp.loc["Downside", col])


def test_cholesky_psd_handles_singular_matrix() -> None:
    """verify cholesky_psd handles positive semi-definite singular correlation matrices."""
    # rank-deficient correlation matrix (rows 0 and 1 perfectly correlated)
    psd_corr = np.array(
        [
            [1.0, 1.0, 0.0],
            [1.0, 1.0, 0.0],
            [0.0, 0.0, 1.0],
        ],
        dtype=float,
    )
    chol = cholesky_psd(psd_corr)
    assert chol.shape == (3, 3)
    assert not np.isnan(chol).any()
    assert np.allclose(chol @ chol.T, psd_corr, atol=1e-6)


def test_monte_carlo_determinism_monotonicity_and_zero_vol_limit(
    actuals_df: pd.DataFrame,
) -> None:
    """verify 5000-path monte carlo determinism, p10<=p50<=p90 monotonicity, and zero-vol limit."""
    cfg = ForecastAssumptions(horizon_months=18)
    res1 = run_monte_carlo(actuals_df, assumptions=cfg, n_paths=5_000, seed=DEFAULT_MC_SEED)
    res2 = run_monte_carlo(actuals_df, assumptions=cfg, n_paths=5_000, seed=DEFAULT_MC_SEED)

    pd.testing.assert_frame_equal(res1.bands_df, res2.bands_df)
    assert res1.summary == res2.summary
    assert res1.revenue_paths.shape == (5_000, 18)

    bands = res1.bands_df
    num_df = bands.select_dtypes(include=[np.number])
    assert not np.isnan(num_df.to_numpy()).any()
    assert not np.isinf(num_df.to_numpy()).any()

    for prefix in ("rev", "ebitda", "fcf", "cash"):
        assert bool((bands[f"{prefix}_p10_usd"] <= bands[f"{prefix}_p50_usd"]).all())
        assert bool((bands[f"{prefix}_p50_usd"] <= bands[f"{prefix}_p90_usd"]).all())

    # zero-volatility limit must collapse exactly onto deterministic forecast
    _, det_stmt = run_driver_forecast(actuals_df, assumptions=cfg)
    zero_res = run_monte_carlo(
        actuals_df,
        assumptions=cfg,
        n_paths=200,
        seed=DEFAULT_MC_SEED,
        shock_stds=np.zeros(5, dtype=float),
    )
    assert np.allclose(zero_res.bands_df["rev_p50_usd"], det_stmt["net_revenue_usd"], rtol=1e-9)
    assert np.allclose(zero_res.bands_df["ebitda_p50_usd"], det_stmt["ebitda_usd"], rtol=1e-9)
    assert np.allclose(zero_res.bands_df["fcf_p50_usd"], det_stmt["fcf_usd"], rtol=1e-9)
    assert np.allclose(zero_res.bands_df["cash_p50_usd"], det_stmt["ending_cash_usd"], rtol=1e-9)


def test_tornado_sensitivity_fcf_and_ebitda(actuals_df: pd.DataFrame) -> None:
    """verify oat tornado sensitivity sorting, completeness, and working capital isolation."""
    fcf_t = run_tornado_sensitivity(actuals_df, target="fcf")
    ebitda_t = run_tornado_sensitivity(actuals_df, target="ebitda")

    assert len(fcf_t) == 8
    assert len(ebitda_t) == 8
    assert fcf_t["spread_usd"].is_monotonic_decreasing
    assert ebitda_t["spread_usd"].is_monotonic_decreasing

    # dso and dpo must impact fcf (>0 spread) while having zero impact on ebitda
    fcf_by_field = fcf_t.set_index("field")
    ebitda_by_field = ebitda_t.set_index("field")
    assert float(fcf_by_field.loc["dso_days_delta", "spread_usd"]) > 0.0
    assert float(fcf_by_field.loc["dpo_days_delta", "spread_usd"]) > 0.0
    assert float(ebitda_by_field.loc["dso_days_delta", "spread_usd"]) <= 1e-6
    assert float(ebitda_by_field.loc["dpo_days_delta", "spread_usd"]) <= 1e-6
