"""vectorized cholesky monte carlo simulator and oat tornado sensitivity engine."""

from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np
import pandas as pd
from scipy.linalg import cholesky

from fpa_engine.forecast import ForecastAssumptions, run_driver_forecast
from fpa_engine.statements import DEFAULT_BEGINNING_CASH_USD, build_monthly_statements

DEFAULT_MC_SEED = 42
DEFAULT_N_PATHS = 5_000

# shock order: [fx_shock, vol_growth_shock, take_rate_shock, churn_shock, cogs_pct_shock]
DEFAULT_SHOCK_STDS = np.array([0.025, 0.018, 0.0008, 0.0020, 0.0050], dtype=float)

DEFAULT_CORR_MATRIX = np.array(
    [
        [1.00, -0.45, -0.25, 0.40, 0.30],
        [-0.45, 1.00, 0.20, -0.55, -0.20],
        [-0.25, 0.20, 1.00, -0.15, -0.10],
        [0.40, -0.55, -0.15, 1.00, 0.25],
        [0.30, -0.20, -0.10, 0.25, 1.00],
    ],
    dtype=float,
)


@dataclass(frozen=True)
class MonteCarloResult:
    """container for monte carlo percentile bands, summary liquidity metrics, and raw paths."""

    bands_df: pd.DataFrame
    summary: dict[str, float]
    revenue_paths: np.ndarray
    ebitda_paths: np.ndarray
    fcf_paths: np.ndarray
    ending_cash_paths: np.ndarray


def cholesky_psd(corr_matrix: np.ndarray, min_eig: float = 1e-10) -> np.ndarray:
    """compute lower-triangular cholesky factor with positive semi-definite fallback."""
    mat = np.asarray(corr_matrix, dtype=float)
    if mat.ndim != 2 or mat.shape[0] != mat.shape[1]:
        raise ValueError(f"correlation matrix must be square, got shape {mat.shape}")
    if not np.allclose(mat, mat.T, atol=1e-8):
        raise ValueError("correlation matrix must be symmetric.")

    sym_mat = 0.5 * (mat + mat.T)
    try:
        return np.asarray(cholesky(sym_mat, lower=True), dtype=float)
    except np.linalg.LinAlgError:
        # floor negative or zero eigenvalues and re-normalize to a valid correlation matrix
        eigvals, eigvecs = np.linalg.eigh(sym_mat)
        clipped = np.maximum(eigvals, min_eig)
        reconstructed = (eigvecs * clipped) @ eigvecs.T
        diag = np.sqrt(np.diag(reconstructed))
        reconstructed = reconstructed / np.outer(diag, diag)
        reconstructed = 0.5 * (reconstructed + reconstructed.T)
        return np.asarray(cholesky(reconstructed, lower=True), dtype=float)


def run_monte_carlo(
    actuals_df: pd.DataFrame,
    assumptions: ForecastAssumptions | None = None,
    n_paths: int = DEFAULT_N_PATHS,
    seed: int = DEFAULT_MC_SEED,
    corr_matrix: np.ndarray | None = None,
    shock_stds: np.ndarray | None = None,
    historical_beginning_cash_usd: float = DEFAULT_BEGINNING_CASH_USD,
) -> MonteCarloResult:
    """run vectorized correlated monte carlo simulation over the forecast horizon."""
    if n_paths < 100:
        raise ValueError(f"n_paths must be >= 100, got {n_paths}")

    cfg = assumptions or ForecastAssumptions()
    corr = DEFAULT_CORR_MATRIX if corr_matrix is None else np.asarray(corr_matrix, dtype=float)
    stds = DEFAULT_SHOCK_STDS if shock_stds is None else np.asarray(shock_stds, dtype=float)

    if stds.shape != (5,) or corr.shape != (5, 5):
        raise ValueError("corr_matrix must be (5, 5) and shock_stds must be (5,).")

    # anchor simulation on exact deterministic driver forecast and historical closing balances
    hist_monthly = build_monthly_statements(
        actuals_df,
        beginning_cash_usd=historical_beginning_cash_usd,
    )
    opening_cash = float(hist_monthly["ending_cash_usd"].iloc[-1])
    opening_nwc = float(hist_monthly["nwc_usd"].iloc[-1])

    fg, f_stmt = run_driver_forecast(
        actuals_df,
        assumptions=cfg,
        historical_beginning_cash_usd=historical_beginning_cash_usd,
    )
    horizon = len(f_stmt)

    # separate usd and non-usd revenue exposure so fx shocks only impact local-currency markets
    fg_usd = (
        fg[fg["currency"] == "USD"]
        .groupby("period", sort=True)["net_revenue_usd"]
        .sum()
        .reindex(f_stmt["period"], fill_value=0.0)
        .to_numpy(dtype=float)
    )
    base_rev_total = f_stmt["net_revenue_usd"].to_numpy(dtype=float)
    base_rev_fx = np.maximum(0.0, base_rev_total - fg_usd)

    base_cogs_pct = np.where(
        base_rev_total > 0.0,
        f_stmt["cogs_usd"].to_numpy(dtype=float) / base_rev_total,
        0.30,
    )
    base_opex = f_stmt["total_opex_usd"].to_numpy(dtype=float)
    base_da = f_stmt["da_usd"].to_numpy(dtype=float)
    base_capex = f_stmt["capex_usd"].to_numpy(dtype=float)
    base_eff_tax = f_stmt["effective_tax_rate"].to_numpy(dtype=float)

    base_ar_ratio = np.where(
        base_rev_total > 0.0,
        f_stmt["ar_usd"].to_numpy(dtype=float) / base_rev_total,
        0.0,
    )
    base_cost_total = f_stmt["cogs_usd"].to_numpy(dtype=float) + base_opex
    base_ap_ratio = np.where(
        base_cost_total > 0.0,
        f_stmt["ap_usd"].to_numpy(dtype=float) / base_cost_total,
        0.0,
    )
    avg_base_take_rate = float(fg["take_rate"].mean())

    # draw correlated standard normal innovations across all (n_paths, horizon) simultaneously
    chol = cholesky_psd(corr)
    rng = np.random.default_rng(seed)
    z = rng.standard_normal(size=(n_paths, horizon, 5))
    shocks = (z @ chol.T) * stds[None, None, :]

    fx_shocks = shocks[:, :, 0]
    vol_shocks = shocks[:, :, 1]
    take_shocks = shocks[:, :, 2]
    churn_shocks = shocks[:, :, 3]
    cogs_shocks = shocks[:, :, 4]

    # vectorized path evolution with zero python loops over paths or months
    fx_cum = np.clip(np.cumsum(fx_shocks, axis=1), -0.35, 0.65)
    vol_step = np.clip(1.0 + vol_shocks - churn_shocks, 0.80, 1.25)
    vol_cum = np.cumprod(vol_step, axis=1)
    take_mult = np.clip(
        1.0 + np.cumsum(take_shocks, axis=1) / max(avg_base_take_rate, 1e-4),
        0.70,
        1.35,
    )

    revenue_paths = (fg_usd[None, :] + base_rev_fx[None, :] / (1.0 + fx_cum)) * vol_cum * take_mult
    cogs_pct_paths = np.clip(base_cogs_pct[None, :] + np.cumsum(cogs_shocks, axis=1), 0.05, 0.85)
    cogs_paths = revenue_paths * cogs_pct_paths
    gp_paths = revenue_paths - cogs_paths

    # opex consists of 75 percent fixed cost base and 25 percent volume-linked variable cost
    opex_paths = base_opex[None, :] * (0.75 + 0.25 * vol_cum)
    ebitda_paths = gp_paths - opex_paths
    ebit_paths = ebitda_paths - base_da[None, :]
    taxes_paths = np.maximum(0.0, ebit_paths) * base_eff_tax[None, :]
    ni_paths = ebit_paths - taxes_paths

    ar_paths = revenue_paths * base_ar_ratio[None, :]
    ap_paths = (cogs_paths + opex_paths) * base_ap_ratio[None, :]
    nwc_paths = ar_paths - ap_paths
    prior_nwc_paths = np.concatenate(
        [np.full((n_paths, 1), opening_nwc, dtype=float), nwc_paths[:, :-1]],
        axis=1,
    )
    delta_nwc_paths = nwc_paths - prior_nwc_paths

    ocf_paths = ni_paths + base_da[None, :] - delta_nwc_paths
    fcf_paths = ocf_paths - base_capex[None, :]
    ending_cash_paths = opening_cash + np.cumsum(fcf_paths, axis=1)

    # compute p10, p50, and p90 bands across paths
    rev_q = np.percentile(revenue_paths, [10, 50, 90], axis=0)
    ebitda_q = np.percentile(ebitda_paths, [10, 50, 90], axis=0)
    fcf_q = np.percentile(fcf_paths, [10, 50, 90], axis=0)
    cash_q = np.percentile(ending_cash_paths, [10, 50, 90], axis=0)

    bands_df = pd.DataFrame(
        {
            "period": f_stmt["period"].to_numpy(),
            "month_date": f_stmt["month_date"].to_numpy(),
            "rev_p10_usd": rev_q[0],
            "rev_p50_usd": rev_q[1],
            "rev_p90_usd": rev_q[2],
            "ebitda_p10_usd": ebitda_q[0],
            "ebitda_p50_usd": ebitda_q[1],
            "ebitda_p90_usd": ebitda_q[2],
            "fcf_p10_usd": fcf_q[0],
            "fcf_p50_usd": fcf_q[1],
            "fcf_p90_usd": fcf_q[2],
            "cash_p10_usd": cash_q[0],
            "cash_p50_usd": cash_q[1],
            "cash_p90_usd": cash_q[2],
        }
    )

    # compute liquidity runway and downside cash metrics across all paths
    min_cash_per_path = np.min(ending_cash_paths, axis=1)
    negative_mask = ending_cash_paths < 0.0
    ever_negative = np.any(negative_mask, axis=1)
    first_neg_idx = np.where(ever_negative, np.argmax(negative_mask, axis=1), horizon)
    cum_fcf_per_path = np.sum(fcf_paths, axis=1)

    summary = {
        "n_paths": float(n_paths),
        "horizon_months": float(horizon),
        "opening_cash_usd": opening_cash,
        "p10_ending_cash_usd": float(cash_q[0, -1]),
        "p50_ending_cash_usd": float(cash_q[1, -1]),
        "p90_ending_cash_usd": float(cash_q[2, -1]),
        "p10_min_cash_usd": float(np.percentile(min_cash_per_path, 10)),
        "p10_cum_fcf_usd": float(np.percentile(cum_fcf_per_path, 10)),
        "p50_cum_fcf_usd": float(np.percentile(cum_fcf_per_path, 50)),
        "p90_cum_fcf_usd": float(np.percentile(cum_fcf_per_path, 90)),
        "prob_negative_cash": float(np.mean(ever_negative)),
        "p10_runway_months": float(np.percentile(first_neg_idx, 10)),
    }

    return MonteCarloResult(
        bands_df=bands_df,
        summary=summary,
        revenue_paths=revenue_paths,
        ebitda_paths=ebitda_paths,
        fcf_paths=fcf_paths,
        ending_cash_paths=ending_cash_paths,
    )


def run_tornado_sensitivity(
    actuals_df: pd.DataFrame,
    base_assumptions: ForecastAssumptions | None = None,
    target: str = "fcf",
    historical_beginning_cash_usd: float = DEFAULT_BEGINNING_CASH_USD,
) -> pd.DataFrame:
    """run one-at-a-time symmetric tornado sensitivity on cumulative fcf or ebitda."""
    if target not in ("fcf", "ebitda"):
        raise ValueError(f"target must be 'fcf' or 'ebitda', got {target!r}")

    base_cfg = base_assumptions or ForecastAssumptions()
    metric_col = "fcf_usd" if target == "fcf" else "ebitda_usd"

    _, base_stmt = run_driver_forecast(
        actuals_df,
        assumptions=base_cfg,
        historical_beginning_cash_usd=historical_beginning_cash_usd,
    )
    base_total = float(base_stmt[metric_col].sum())

    # symmetric driver perturbations: (display_label, field_name, delta)
    driver_shocks: list[tuple[str, str, float]] = [
        ("Take Rate (+/- 25 bps)", "take_rate_bps_delta", 25.0),
        ("Monthly Churn (+/- 50 bps)", "churn_bps_delta", 50.0),
        ("Volume Growth (+/- 500 bps)", "volume_growth_annual", 0.05),
        ("FX Rate Shock (+/- 10%)", "fx_shock_pct", 0.10),
        ("COGS % (+/- 150 bps)", "cogs_bps_delta", 150.0),
        ("CAC (+/- 15%)", "cac_pct_delta", 0.15),
        ("DSO (+/- 5 days)", "dso_days_delta", 5.0),
        ("DPO (+/- 5 days)", "dpo_days_delta", 5.0),
    ]

    records: list[dict[str, object]] = []
    for label, field_name, delta in driver_shocks:
        base_val = float(getattr(base_cfg, field_name))
        low_cfg = replace(base_cfg, **{field_name: base_val - delta})
        high_cfg = replace(base_cfg, **{field_name: base_val + delta})

        _, low_stmt = run_driver_forecast(
            actuals_df,
            assumptions=low_cfg,
            historical_beginning_cash_usd=historical_beginning_cash_usd,
        )
        _, high_stmt = run_driver_forecast(
            actuals_df,
            assumptions=high_cfg,
            historical_beginning_cash_usd=historical_beginning_cash_usd,
        )

        low_total = float(low_stmt[metric_col].sum())
        high_total = float(high_stmt[metric_col].sum())
        downside_impact = min(low_total, high_total) - base_total
        upside_impact = max(low_total, high_total) - base_total

        records.append(
            {
                "driver": label,
                "field": field_name,
                "target": target,
                "base_value_usd": base_total,
                "minus_shock_value_usd": low_total,
                "plus_shock_value_usd": high_total,
                "downside_impact_usd": downside_impact,
                "upside_impact_usd": upside_impact,
                "spread_usd": upside_impact - downside_impact,
            }
        )

    tornado_df = pd.DataFrame(records)
    return tornado_df.sort_values("spread_usd", ascending=False).reset_index(drop=True)
