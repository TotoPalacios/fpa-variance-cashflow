"""streamlit executive dashboard for fpa variance, gaap statements, forecast, and monte carlo."""

from __future__ import annotations

from dataclasses import asdict

import numpy as np
import pandas as pd
import streamlit as st

from fpa_engine.charts import (
    build_monte_carlo_fan_chart,
    build_pnl_fcf_trend,
    build_pvm_fx_waterfall,
    build_scenario_comparison_chart,
    build_tornado_chart,
    build_unit_economics_chart,
)
from fpa_engine.data_gen import REGION_CONFIGS
from fpa_engine.forecast import (
    SCENARIO_PRESETS,
    ForecastAssumptions,
    run_driver_forecast,
    run_scenario_comparison,
)
from fpa_engine.monte_carlo import (
    DEFAULT_MC_SEED,
    DEFAULT_N_PATHS,
    run_monte_carlo,
    run_tornado_sensitivity,
)
from fpa_engine.statements import (
    DEFAULT_BEGINNING_CASH_USD,
    aggregate_quarterly_statements,
    build_monthly_statements,
    validate_statement_identities,
)
from fpa_engine.variance import compute_pvm_fx_bridge, summarize_bridge
from fpa_engine.warehouse import FPAWarehouse

RECON_TOL = 1e-6


def _fmt_usd(val: float) -> str:
    """format usd metric for executive kpi cards."""
    abs_val = abs(val)
    sign = "-" if val < 0 else ""
    if abs_val >= 1e9:
        return f"{sign}${abs_val / 1e9:,.2f}B"
    if abs_val >= 1e6:
        return f"{sign}${abs_val / 1e6:,.2f}M"
    if abs_val >= 1e3:
        return f"{sign}${abs_val / 1e3:,.1f}K"
    return f"{sign}${abs_val:,.0f}"


def _df_to_csv_bytes(df: pd.DataFrame) -> bytes:
    """serialize dataframe to utf-8 csv bytes for streamlit download buttons."""
    return df.to_csv(index=False).encode("utf-8")


@st.cache_data(show_spinner=False)
def load_warehouse_data(data_dir: str = "data") -> dict[str, object]:
    """materialize duckdb warehouse marts and integrity checks without sharing connections."""
    with FPAWarehouse(data_dir=data_dir, auto_generate=True) as wh:
        return {
            "actuals": wh.get_actuals(),
            "budget": wh.get_budget(),
            "monthly_grain": wh.get_monthly_grain(),
            "consolidated_monthly": wh.get_consolidated_monthly(),
            "driver_kpis": wh.get_driver_kpis(),
            "nan_inf_audit": wh.validate_no_nan_or_inf(),
        }


@st.cache_data(show_spinner=False)
def cached_monte_carlo(
    actuals_df: pd.DataFrame,
    assumptions_dict: dict[str, float | int],
    n_paths: int,
    seed: int,
) -> tuple[pd.DataFrame, dict[str, float]]:
    """run and cache monte carlo percentile bands and summary metrics."""
    cfg = ForecastAssumptions(**assumptions_dict)
    res = run_monte_carlo(actuals_df, assumptions=cfg, n_paths=n_paths, seed=seed)
    return res.bands_df, res.summary


@st.cache_data(show_spinner=False)
def cached_tornado(
    actuals_df: pd.DataFrame,
    assumptions_dict: dict[str, float | int],
    target: str,
) -> pd.DataFrame:
    """run and cache oat tornado sensitivity table."""
    cfg = ForecastAssumptions(**assumptions_dict)
    return run_tornado_sensitivity(actuals_df, base_assumptions=cfg, target=target)


def _check_statement_reconciliation(stmt_df: pd.DataFrame) -> tuple[bool, float, str]:
    """run live gaap statement identity check and return (passed, max_cash_err, detail)."""
    try:
        validate_statement_identities(stmt_df, tol=RECON_TOL)
        cash_err = float(
            np.max(
                np.abs(
                    stmt_df["beginning_cash_usd"]
                    + stmt_df["net_cash_flow_usd"]
                    - stmt_df["ending_cash_usd"]
                )
            )
        )
        return True, cash_err, f"GAAP identities passed (max cash residual {cash_err:.2e} <= 1e-6)"
    except ValueError as exc:
        return False, float("nan"), str(exc)


def _init_sidebar_defaults(
    all_periods: list[str],
    all_business_lines: list[str],
    all_currencies: list[str],
) -> None:
    """initialize session state defaults for sidebar filters and driver sliders."""
    base = SCENARIO_PRESETS["Base"]
    defaults: dict[str, object] = {
        "period_window": (all_periods[0], all_periods[-1]),
        "selected_business_lines": all_business_lines,
        "selected_currencies": all_currencies,
        "scenario_preset": "Base",
        "horizon_months": base.horizon_months,
        "take_rate_bps_delta": float(base.take_rate_bps_delta),
        "churn_bps_delta": float(base.churn_bps_delta),
        "cac_pct_delta": float(base.cac_pct_delta * 100.0),
        "dso_days_delta": float(base.dso_days_delta),
        "dpo_days_delta": float(base.dpo_days_delta),
        "fx_shock_pct": float(base.fx_shock_pct * 100.0),
        "volume_growth_annual": float(base.volume_growth_annual * 100.0),
        "mc_n_paths": DEFAULT_N_PATHS,
        "mc_seed": DEFAULT_MC_SEED,
    }
    for key, val in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = val


def _apply_preset_to_state(preset_name: str) -> None:
    """load a named scenario preset into the driver slider session state."""
    preset = SCENARIO_PRESETS[preset_name]
    st.session_state["horizon_months"] = preset.horizon_months
    st.session_state["take_rate_bps_delta"] = float(preset.take_rate_bps_delta)
    st.session_state["churn_bps_delta"] = float(preset.churn_bps_delta)
    st.session_state["cac_pct_delta"] = float(preset.cac_pct_delta * 100.0)
    st.session_state["dso_days_delta"] = float(preset.dso_days_delta)
    st.session_state["dpo_days_delta"] = float(preset.dpo_days_delta)
    st.session_state["fx_shock_pct"] = float(preset.fx_shock_pct * 100.0)
    st.session_state["volume_growth_annual"] = float(preset.volume_growth_annual * 100.0)


def _reset_all_controls(
    all_periods: list[str],
    all_business_lines: list[str],
    all_currencies: list[str],
) -> None:
    """reset all filters, driver sliders, and monte carlo settings to baseline defaults."""
    st.session_state["period_window"] = (all_periods[0], all_periods[-1])
    st.session_state["selected_business_lines"] = all_business_lines
    st.session_state["selected_currencies"] = all_currencies
    st.session_state["scenario_preset"] = "Base"
    _apply_preset_to_state("Base")
    st.session_state["mc_n_paths"] = DEFAULT_N_PATHS
    st.session_state["mc_seed"] = DEFAULT_MC_SEED


def main() -> None:
    """render the full fp&a variance, statements, forecast, and monte carlo dashboard."""
    st.set_page_config(
        page_title="FP&A Variance & Cash Flow Engine",
        layout="wide",
        initial_sidebar_state="expanded",
    )

    st.title("FP&A Variance Bridge & Stochastic Cash Flow Engine")
    st.caption(
        "Driver-based forecasting, exact PVM + FX variance decomposition, US GAAP statements, "
        "and correlated Cholesky Monte Carlo simulation (all consolidated figures in USD)."
    )

    data = load_warehouse_data()
    actuals_all: pd.DataFrame = data["actuals"]  # type: ignore[assignment]
    monthly_grain_all: pd.DataFrame = data["monthly_grain"]  # type: ignore[assignment]
    driver_kpis_all: pd.DataFrame = data["driver_kpis"]  # type: ignore[assignment]
    nan_inf_audit: dict[str, int] = data["nan_inf_audit"]  # type: ignore[assignment]

    all_periods = sorted(monthly_grain_all["period"].unique().tolist())
    all_business_lines = sorted(monthly_grain_all["business_line"].unique().tolist())
    preferred_ccy_order = [str(cfg["currency"]) for cfg in REGION_CONFIGS]
    present_ccys = set(monthly_grain_all["currency"].unique().tolist())
    all_currencies = [c for c in preferred_ccy_order if c in present_ccys] + sorted(
        present_ccys - set(preferred_ccy_order)
    )
    currency_to_region = (
        monthly_grain_all[["currency", "region"]]
        .drop_duplicates()
        .set_index("currency")["region"]
        .to_dict()
    )

    _init_sidebar_defaults(all_periods, all_business_lines, all_currencies)

    with st.sidebar:
        st.header("Controls")
        st.button(
            "Reset to Defaults",
            on_click=_reset_all_controls,
            args=(all_periods, all_business_lines, all_currencies),
            use_container_width=True,
        )

        st.subheader("Historical Filters")
        start_p, end_p = st.select_slider(
            "Period Window",
            options=all_periods,
            key="period_window",
        )
        selected_bls = st.multiselect(
            "Business Lines",
            options=all_business_lines,
            key="selected_business_lines",
        )
        selected_ccys = st.multiselect(
            "Region / Currency",
            options=all_currencies,
            format_func=lambda c: f"{currency_to_region.get(c, c)} ({c})",
            key="selected_currencies",
        )

        st.divider()
        st.subheader("Forecast Driver Assumptions")
        st.selectbox(
            "Load Scenario Preset",
            options=list(SCENARIO_PRESETS.keys()),
            key="scenario_preset",
            on_change=lambda: _apply_preset_to_state(st.session_state["scenario_preset"]),
        )
        horizon_months = st.slider(
            "Forecast Horizon (months)",
            min_value=12,
            max_value=24,
            step=1,
            key="horizon_months",
        )
        volume_growth_pct = st.slider(
            "Annual Volume Growth (%)",
            min_value=0.0,
            max_value=35.0,
            step=1.0,
            key="volume_growth_annual",
        )
        take_rate_bps = st.slider(
            "Take Rate Delta (bps)",
            min_value=-50.0,
            max_value=50.0,
            step=5.0,
            key="take_rate_bps_delta",
        )
        churn_bps = st.slider(
            "Monthly Churn Delta (bps)",
            min_value=-100.0,
            max_value=100.0,
            step=5.0,
            key="churn_bps_delta",
        )
        cac_pct = st.slider(
            "CAC Delta (%)",
            min_value=-30.0,
            max_value=30.0,
            step=2.0,
            key="cac_pct_delta",
        )
        dso_days = st.slider(
            "DSO Delta (days)",
            min_value=-10.0,
            max_value=15.0,
            step=1.0,
            key="dso_days_delta",
        )
        dpo_days = st.slider(
            "DPO Delta (days)",
            min_value=-10.0,
            max_value=15.0,
            step=1.0,
            key="dpo_days_delta",
        )
        fx_shock_pct = st.slider(
            "FX Shock vs USD (%)",
            min_value=-20.0,
            max_value=25.0,
            step=1.0,
            help="Positive shock weakens local currencies (ARS/BRL/MXN) vs USD.",
            key="fx_shock_pct",
        )

        st.divider()
        st.subheader("Monte Carlo Settings")
        mc_n_paths = st.slider(
            "Simulation Paths",
            min_value=500,
            max_value=10_000,
            step=500,
            key="mc_n_paths",
        )
        mc_seed = int(
            st.number_input(
                "Random Seed",
                min_value=0,
                max_value=999_999,
                step=1,
                key="mc_seed",
            )
        )

    if not selected_bls or not selected_ccys:
        st.warning("Select at least one business line and one region/currency in the sidebar.")
        st.stop()

    selected_periods = [p for p in all_periods if start_p <= p <= end_p]

    # filter historical frames consistently across all tabs in usd reporting terms
    filtered_actuals = actuals_all[
        actuals_all["period"].isin(selected_periods)
        & actuals_all["business_line"].isin(selected_bls)
        & actuals_all["currency"].isin(selected_ccys)
    ].copy()
    filtered_grain = monthly_grain_all[
        monthly_grain_all["period"].isin(selected_periods)
        & monthly_grain_all["business_line"].isin(selected_bls)
        & monthly_grain_all["currency"].isin(selected_ccys)
    ].copy()
    filtered_kpis = driver_kpis_all[
        driver_kpis_all["period"].isin(selected_periods)
        & driver_kpis_all["business_line"].isin(selected_bls)
        & driver_kpis_all["currency"].isin(selected_ccys)
    ].copy()

    # project forward from final actual month using full history for selected segments
    forecast_base_actuals = actuals_all[
        actuals_all["business_line"].isin(selected_bls)
        & actuals_all["currency"].isin(selected_ccys)
    ].copy()

    assumptions = ForecastAssumptions(
        horizon_months=int(horizon_months),
        take_rate_bps_delta=float(take_rate_bps),
        churn_bps_delta=float(churn_bps),
        cac_pct_delta=float(cac_pct) / 100.0,
        dso_days_delta=float(dso_days),
        dpo_days_delta=float(dpo_days),
        fx_shock_pct=float(fx_shock_pct) / 100.0,
        volume_growth_annual=float(volume_growth_pct) / 100.0,
    )

    hist_monthly_stmt = build_monthly_statements(
        filtered_actuals,
        beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
    )
    hist_quarterly_stmt = aggregate_quarterly_statements(hist_monthly_stmt)

    tab_exec, tab_pvm, tab_forecast, tab_mc, tab_kpis = st.tabs(
        [
            "Executive KPIs & GAAP Statements",
            "PVM+FX Variance Bridge",
            "Forecast & Scenarios",
            "Monte Carlo & Tornado Sensitivity",
            "Driver KPIs / Unit Economics",
        ]
    )

    # tab 1: executive kpis and gaap statements
    with tab_exec:
        total_act_rev = float(filtered_grain["a_net_revenue_usd"].sum())
        total_bud_rev = float(filtered_grain["b_net_revenue_usd"].sum())
        rev_var_pct = (total_act_rev - total_bud_rev) / total_bud_rev if total_bud_rev > 0 else 0.0
        total_gp = float(hist_monthly_stmt["gross_profit_usd"].sum())
        gm_pct = total_gp / total_act_rev if total_act_rev > 0 else 0.0
        total_ebitda = float(hist_monthly_stmt["ebitda_usd"].sum())
        ebitda_margin = total_ebitda / total_act_rev if total_act_rev > 0 else 0.0
        total_fcf = float(hist_monthly_stmt["fcf_usd"].sum())
        ending_cash = float(hist_monthly_stmt["ending_cash_usd"].iloc[-1])

        c1, c2, c3, c4, c5 = st.columns(5)
        c1.metric("Net Revenue (USD)", _fmt_usd(total_act_rev), f"{rev_var_pct:+.1%} vs Budget")
        c2.metric("Gross Profit (USD)", _fmt_usd(total_gp), f"{gm_pct:.1%} GM")
        c3.metric("EBITDA (USD)", _fmt_usd(total_ebitda), f"{ebitda_margin:.1%} Margin")
        c4.metric("Free Cash Flow (USD)", _fmt_usd(total_fcf))
        c5.metric("Ending Cash (USD)", _fmt_usd(ending_cash))

        m_ok, _, m_msg = _check_statement_reconciliation(hist_monthly_stmt)
        q_ok, _, q_msg = _check_statement_reconciliation(hist_quarterly_stmt)
        total_nan_inf = sum(nan_inf_audit.values())
        if m_ok and q_ok and total_nan_inf == 0:
            st.success(
                f"Live Reconciliation Passed - {m_msg} | Quarterly identities verified | "
                f"Warehouse NaN/Inf count: 0 across {len(nan_inf_audit)} views"
            )
        else:
            st.error(
                f"Reconciliation Issue - Monthly: {m_msg} | Quarterly: {q_msg} | "
                f"Warehouse NaN/Inf: {total_nan_inf}"
            )

        cadence = st.radio(
            "Statement Cadence",
            options=["Monthly", "Quarterly"],
            horizontal=True,
            key="exec_cadence",
        )
        display_stmt = hist_monthly_stmt if cadence == "Monthly" else hist_quarterly_stmt
        st.plotly_chart(
            build_pnl_fcf_trend(display_stmt, cadence=cadence.lower()),
            theme=None,
        )

        st.subheader(f"{cadence} Consolidated US GAAP Statement (USD)")
        st.dataframe(display_stmt, hide_index=True)
        st.download_button(
            label=f"Download {cadence} GAAP Statement (CSV)",
            data=_df_to_csv_bytes(display_stmt),
            file_name=f"gaap_statement_{cadence.lower()}.csv",
            mime="text/csv",
        )

    # tab 2: pvm + fx variance bridge
    with tab_pvm:
        metric_choice = st.radio(
            "Variance Metric",
            options=["Net Revenue", "Gross Profit"],
            horizontal=True,
            key="pvm_metric_choice",
        )
        metric_key = "revenue" if metric_choice == "Net Revenue" else "gross_profit"
        bridge_df = compute_pvm_fx_bridge(
            filtered_grain,
            metric=metric_key,
            tol=RECON_TOL,
        )
        bridge_total = summarize_bridge(bridge_df).iloc[0]
        max_grain_err = float(np.max(np.abs(bridge_df["reconciliation_diff_usd"])))
        summary_err = abs(float(bridge_total["reconciliation_diff_usd"]))

        if max_grain_err <= RECON_TOL and summary_err <= RECON_TOL:
            st.success(
                f"Live PVM + FX Reconciliation Passed - Budget + Volume + Mix + Price + FX == "
                f"Actual (max residual: {max(max_grain_err, summary_err):.2e} <= 1e-6)"
            )
        else:
            st.error(
                f"PVM + FX Reconciliation Exceeded Tolerance - max residual: "
                f"{max(max_grain_err, summary_err):.2e}"
            )

        b1, b2, b3, b4, b5, b6 = st.columns(6)
        b1.metric("Budget", _fmt_usd(float(bridge_total["budget_usd"])))
        b2.metric("Volume", _fmt_usd(float(bridge_total["volume_effect_usd"])))
        b3.metric("Mix", _fmt_usd(float(bridge_total["mix_effect_usd"])))
        b4.metric("Price / Take-Rate", _fmt_usd(float(bridge_total["price_effect_usd"])))
        b5.metric("FX", _fmt_usd(float(bridge_total["fx_effect_usd"])))
        b6.metric(
            "Actual",
            _fmt_usd(float(bridge_total["actual_usd"])),
            _fmt_usd(float(bridge_total["total_variance_usd"])),
        )

        st.plotly_chart(
            build_pvm_fx_waterfall(bridge_df, metric_label=metric_choice),
            theme=None,
        )

        col_bl, col_ccy = st.columns(2)
        with col_bl:
            st.subheader("Bridge by Business Line (USD)")
            by_bl = summarize_bridge(bridge_df, group_by=["business_line"])
            st.dataframe(by_bl, hide_index=True)
        with col_ccy:
            st.subheader("Bridge by Currency (USD)")
            by_ccy = summarize_bridge(bridge_df, group_by=["currency"])
            st.dataframe(by_ccy, hide_index=True)

        dl1, dl2 = st.columns(2)
        dl1.download_button(
            label="Download Grain-Level Variance Bridge (CSV)",
            data=_df_to_csv_bytes(bridge_df),
            file_name=f"pvm_fx_bridge_{metric_key}_grain.csv",
            mime="text/csv",
        )
        dl2.download_button(
            label="Download Business Line Summary (CSV)",
            data=_df_to_csv_bytes(by_bl),
            file_name=f"pvm_fx_bridge_{metric_key}_by_business_line.csv",
            mime="text/csv",
        )

    # tab 3: forecast and scenarios
    with tab_forecast:
        _, forecast_stmt = run_driver_forecast(
            forecast_base_actuals,
            assumptions=assumptions,
            historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
        )
        scenario_comp_df = run_scenario_comparison(
            forecast_base_actuals,
            horizon_months=int(horizon_months),
            historical_beginning_cash_usd=DEFAULT_BEGINNING_CASH_USD,
        )

        f_ok, _, f_msg = _check_statement_reconciliation(forecast_stmt)
        if f_ok:
            st.success(f"Forecast Statement Check Passed - {f_msg}")
        else:
            st.error(f"Forecast Statement Check Failed - {f_msg}")

        cum_f_rev = float(forecast_stmt["net_revenue_usd"].sum())
        cum_f_ebitda = float(forecast_stmt["ebitda_usd"].sum())
        cum_f_fcf = float(forecast_stmt["fcf_usd"].sum())
        f_end_cash = float(forecast_stmt["ending_cash_usd"].iloc[-1])

        f1, f2, f3, f4 = st.columns(4)
        f1.metric(f"{horizon_months}M Forecast Revenue", _fmt_usd(cum_f_rev))
        f2.metric(
            f"{horizon_months}M Forecast EBITDA",
            _fmt_usd(cum_f_ebitda),
            f"{(cum_f_ebitda / cum_f_rev if cum_f_rev > 0 else 0.0):.1%} Margin",
        )
        f3.metric(f"{horizon_months}M Forecast FCF", _fmt_usd(cum_f_fcf))
        f4.metric("Projected Ending Cash", _fmt_usd(f_end_cash))

        st.plotly_chart(
            build_pnl_fcf_trend(
                forecast_stmt,
                cadence="monthly",
                title=f"Custom Driver Forecast ({horizon_months} Months) - P&L and FCF",
            ),
            theme=None,
        )

        st.plotly_chart(
            build_scenario_comparison_chart(scenario_comp_df),
            theme=None,
        )
        st.subheader("Scenario Comparison Summary (USD)")
        st.dataframe(scenario_comp_df, hide_index=True)

        fd1, fd2 = st.columns(2)
        fd1.download_button(
            label="Download Custom Forecast Statement (CSV)",
            data=_df_to_csv_bytes(forecast_stmt),
            file_name="driver_forecast_monthly.csv",
            mime="text/csv",
        )
        fd2.download_button(
            label="Download Scenario Comparison (CSV)",
            data=_df_to_csv_bytes(scenario_comp_df),
            file_name="scenario_comparison.csv",
            mime="text/csv",
        )

    # tab 4: monte carlo and tornado sensitivity
    with tab_mc:
        assumptions_dict = asdict(assumptions)
        bands_df, mc_summary = cached_monte_carlo(
            forecast_base_actuals,
            assumptions_dict=assumptions_dict,
            n_paths=int(mc_n_paths),
            seed=mc_seed,
        )

        m1, m2, m3, m4, m5 = st.columns(5)
        m1.metric("P10 Ending Cash", _fmt_usd(mc_summary["p10_ending_cash_usd"]))
        m2.metric("P50 Ending Cash", _fmt_usd(mc_summary["p50_ending_cash_usd"]))
        m3.metric("P90 Ending Cash", _fmt_usd(mc_summary["p90_ending_cash_usd"]))
        m4.metric("P10 Minimum Cash", _fmt_usd(mc_summary["p10_min_cash_usd"]))
        m5.metric(
            "Prob. Negative Cash",
            f"{mc_summary['prob_negative_cash']:.1%}",
            f"P10 Runway: {mc_summary['p10_runway_months']:.0f}M",
        )

        fan_metric_map = {
            "Ending Cash": ("cash", "ending_cash_usd"),
            "Free Cash Flow": ("fcf", "fcf_usd"),
            "EBITDA": ("ebitda", "ebitda_usd"),
            "Net Revenue": ("revenue", "net_revenue_usd"),
        }
        selected_fan_label = st.radio(
            "Fan Chart Metric",
            options=list(fan_metric_map.keys()),
            horizontal=True,
            key="mc_fan_metric",
        )
        fan_key, det_col = fan_metric_map[selected_fan_label]
        st.plotly_chart(
            build_monte_carlo_fan_chart(
                bands_df,
                metric=fan_key,
                deterministic_series=forecast_stmt[det_col],
            ),
            theme=None,
        )

        st.divider()
        tornado_choice = st.radio(
            "Tornado Sensitivity Target",
            options=["Cumulative FCF", "Cumulative EBITDA"],
            horizontal=True,
            key="tornado_target",
        )
        tornado_key = "fcf" if tornado_choice == "Cumulative FCF" else "ebitda"
        tornado_df = cached_tornado(
            forecast_base_actuals,
            assumptions_dict=assumptions_dict,
            target=tornado_key,
        )
        st.plotly_chart(
            build_tornado_chart(tornado_df, target_label=tornado_choice),
            theme=None,
        )
        st.dataframe(tornado_df, hide_index=True)

        mc_dl1, mc_dl2 = st.columns(2)
        mc_dl1.download_button(
            label="Download Monte Carlo Bands (CSV)",
            data=_df_to_csv_bytes(bands_df),
            file_name="monte_carlo_bands.csv",
            mime="text/csv",
        )
        mc_dl2.download_button(
            label="Download Tornado Sensitivity (CSV)",
            data=_df_to_csv_bytes(tornado_df),
            file_name=f"tornado_sensitivity_{tornado_key}.csv",
            mime="text/csv",
        )

    # tab 5: driver kpis and unit economics
    with tab_kpis:
        latest_p = filtered_kpis["period"].max()
        latest_kpis = filtered_kpis[filtered_kpis["period"] == latest_p]
        total_users = float(latest_kpis["a_active_users"].sum())
        w_arpu = float(
            np.average(latest_kpis["a_arpu_usd"], weights=latest_kpis["a_active_users"])
        )
        w_take = float(
            np.average(latest_kpis["a_take_rate"], weights=latest_kpis["a_active_users"])
        )
        w_churn = float(
            np.average(latest_kpis["a_churn_rate"], weights=latest_kpis["a_active_users"])
        )
        w_ltv_cac = float(
            np.average(latest_kpis["a_ltv_to_cac"], weights=latest_kpis["a_active_users"])
        )

        k1, k2, k3, k4, k5 = st.columns(5)
        k1.metric(f"Active Users ({latest_p})", f"{total_users:,.0f}")
        k2.metric("Weighted ARPU (USD)", f"${w_arpu:,.2f}")
        k3.metric("Weighted Take Rate", f"{w_take:.2%}")
        k4.metric("Weighted Monthly Churn", f"{w_churn:.2%}")
        k5.metric("Weighted LTV / CAC", f"{w_ltv_cac:.2f}x")

        st.plotly_chart(build_unit_economics_chart(filtered_kpis), theme=None)

        st.subheader("Segment Driver KPIs (Window Average)")
        seg_summary = (
            filtered_kpis.groupby(["business_line", "region", "currency"], as_index=False)
            .agg(
                avg_active_users=("a_active_users", "mean"),
                actual_arpu_usd=("a_arpu_usd", "mean"),
                budget_arpu_usd=("b_arpu_usd", "mean"),
                actual_take_rate=("a_take_rate", "mean"),
                actual_churn_rate=("a_churn_rate", "mean"),
                actual_cac_usd=("a_cac_usd", "mean"),
                actual_ltv_proxy_usd=("a_ltv_proxy_usd", "mean"),
                actual_ltv_to_cac=("a_ltv_to_cac", "mean"),
            )
            .sort_values(["business_line", "currency"])
            .reset_index(drop=True)
        )
        st.dataframe(seg_summary, hide_index=True)
        st.download_button(
            label="Download Driver KPIs (CSV)",
            data=_df_to_csv_bytes(filtered_kpis),
            file_name="driver_kpis.csv",
            mime="text/csv",
        )


if __name__ == "__main__":
    main()
