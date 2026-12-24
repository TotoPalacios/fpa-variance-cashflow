"""reusable plotly figure builders for variance, statements, forecast, and monte carlo views."""

from __future__ import annotations

import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from fpa_engine.variance import build_waterfall_table

THEME = {
    "paper_bg": "#0E1117",
    "plot_bg": "#141923",
    "grid": "#242C3A",
    "text": "#E6EDF3",
    "muted": "#9BA7B4",
    "favorable": "#22C55E",
    "unfavorable": "#EF4444",
    "total": "#3B82F6",
    "accent": "#F59E0B",
    "cyan": "#06B6D4",
    "purple": "#A855F7",
    "band_fill": "rgba(59, 130, 246, 0.22)",
    "connector": "#4B5563",
}

MC_METRIC_CONFIG: dict[str, tuple[str, str]] = {
    "revenue": ("rev", "Net Revenue (USD)"),
    "ebitda": ("ebitda", "EBITDA (USD)"),
    "fcf": ("fcf", "Free Cash Flow (USD)"),
    "cash": ("cash", "Ending Cash (USD)"),
}


def _apply_executive_theme(
    fig: go.Figure,
    title: str,
    y_title: str = "",
    x_title: str = "",
    height: int = 440,
) -> go.Figure:
    """apply consistent dark executive styling with non-overlapping title and legend."""
    fig.update_layout(
        title={
            "text": title,
            "x": 0.01,
            "y": 0.96,
            "xanchor": "left",
            "yanchor": "top",
            "font": {"size": 16, "color": THEME["text"]},
        },
        paper_bgcolor=THEME["paper_bg"],
        plot_bgcolor=THEME["plot_bg"],
        font={
            "family": "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
            "color": THEME["text"],
        },
        height=height,
        margin={"l": 64, "r": 48, "t": 78, "b": 64},
        legend={
            "orientation": "h",
            "yanchor": "bottom",
            "y": 1.02,
            "xanchor": "right",
            "x": 1.0,
            "bgcolor": "rgba(0,0,0,0)",
            "font": {"size": 12, "color": THEME["muted"]},
        },
        hovermode="x unified",
        hoverlabel={
            "bgcolor": "#1F2937",
            "bordercolor": "#374151",
            "font": {"color": THEME["text"], "size": 12},
        },
    )
    fig.update_xaxes(
        title_text=x_title,
        showgrid=False,
        linecolor=THEME["grid"],
        tickfont={"color": THEME["muted"]},
        title_font={"color": THEME["muted"]},
    )
    fig.update_yaxes(
        title_text=y_title,
        gridcolor=THEME["grid"],
        zerolinecolor=THEME["connector"],
        tickfont={"color": THEME["muted"]},
        title_font={"color": THEME["muted"]},
    )
    return fig


def _fmt_usd_compact(value: float) -> str:
    """format usd values compactly for bar labels."""
    abs_val = abs(value)
    sign = "-" if value < 0 else ""
    if abs_val >= 1e9:
        return f"{sign}${abs_val / 1e9:.2f}B"
    if abs_val >= 1e6:
        return f"{sign}${abs_val / 1e6:.2f}M"
    if abs_val >= 1e3:
        return f"{sign}${abs_val / 1e3:.1f}K"
    return f"{sign}${abs_val:,.0f}"


def build_pvm_fx_waterfall(
    bridge_df: pd.DataFrame,
    metric_label: str = "Net Revenue",
    title: str | None = None,
) -> go.Figure:
    """build a 6-step pvm + fx variance waterfall chart."""
    wf = build_waterfall_table(bridge_df)
    labels = [
        _fmt_usd_compact(val) if m != "relative" else (
            f"+{_fmt_usd_compact(val)}" if val >= 0 else _fmt_usd_compact(val)
        )
        for val, m in zip(wf["amount_usd"], wf["measure"], strict=True)
    ]

    fig = go.Figure(
        go.Waterfall(
            name=metric_label,
            orientation="v",
            measure=wf["measure"].tolist(),
            x=wf["step"].tolist(),
            y=wf["amount_usd"].tolist(),
            text=labels,
            textposition="outside",
            textfont={"size": 11, "color": THEME["text"]},
            connector={"line": {"color": THEME["connector"], "width": 1, "dash": "dot"}},
            increasing={"marker": {"color": THEME["favorable"]}},
            decreasing={"marker": {"color": THEME["unfavorable"]}},
            totals={"marker": {"color": THEME["total"]}},
            hovertemplate="<b>%{x}</b><br>Impact: $%{y:,.0f}<extra></extra>",
        )
    )

    chart_title = title or f"{metric_label} Variance Bridge (PVM + FX)"
    _apply_executive_theme(fig, title=chart_title, y_title="USD", height=440)
    fig.update_layout(hovermode="closest", showlegend=False)
    fig.update_yaxes(tickprefix="$", tickformat=",.2s")
    return fig


def build_pnl_fcf_trend(
    stmt_df: pd.DataFrame,
    cadence: str = "monthly",
    title: str | None = None,
) -> go.Figure:
    """build monthly or quarterly revenue, ebitda, fcf, and ebitda margin trend chart."""
    if cadence not in ("monthly", "quarterly"):
        raise ValueError(f"cadence must be 'monthly' or 'quarterly', got {cadence!r}")

    x_col = "period" if cadence == "monthly" else "quarter"
    if x_col not in stmt_df.columns:
        raise ValueError(f"statement dataframe missing expected column {x_col!r}")

    df = stmt_df.sort_values("month_date").reset_index(drop=True)
    x_vals = df[x_col].tolist()

    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(
        go.Bar(
            name="Net Revenue",
            x=x_vals,
            y=df["net_revenue_usd"].tolist(),
            marker_color=THEME["total"],
            opacity=0.85,
            hovertemplate="Net Revenue: $%{y:,.0f}<extra></extra>",
        ),
        secondary_y=False,
    )
    fig.add_trace(
        go.Bar(
            name="EBITDA",
            x=x_vals,
            y=df["ebitda_usd"].tolist(),
            marker_color=THEME["cyan"],
            opacity=0.88,
            hovertemplate="EBITDA: $%{y:,.0f}<extra></extra>",
        ),
        secondary_y=False,
    )
    fig.add_trace(
        go.Scatter(
            name="Free Cash Flow",
            x=x_vals,
            y=df["fcf_usd"].tolist(),
            mode="lines+markers",
            line={"color": THEME["favorable"], "width": 2.5},
            marker={"size": 6},
            hovertemplate="FCF: $%{y:,.0f}<extra></extra>",
        ),
        secondary_y=False,
    )
    fig.add_trace(
        go.Scatter(
            name="EBITDA Margin %",
            x=x_vals,
            y=df["ebitda_margin_pct"].tolist(),
            mode="lines+markers",
            line={"color": THEME["accent"], "width": 2, "dash": "dot"},
            marker={"size": 5},
            hovertemplate="EBITDA Margin: %{y:.1%}<extra></extra>",
        ),
        secondary_y=True,
    )

    chart_title = title or f"{cadence.capitalize()} P&L and Free Cash Flow Trend"
    _apply_executive_theme(fig, title=chart_title, y_title="USD", height=440)
    fig.update_layout(barmode="group")
    fig.update_yaxes(tickprefix="$", tickformat=",.2s", secondary_y=False)
    fig.update_yaxes(
        title_text="EBITDA Margin %",
        tickformat=".0%",
        showgrid=False,
        tickfont={"color": THEME["accent"]},
        title_font={"color": THEME["accent"]},
        secondary_y=True,
    )
    return fig


def build_scenario_comparison_chart(
    comparison_df: pd.DataFrame,
    title: str = "Forecast Scenario Comparison (Base vs Upside vs Downside)",
) -> go.Figure:
    """build grouped bar chart comparing cumulative revenue, ebitda, fcf, and ending cash."""
    metrics = [
        ("cumulative_revenue_usd", "Cumulative Revenue"),
        ("cumulative_ebitda_usd", "Cumulative EBITDA"),
        ("cumulative_fcf_usd", "Cumulative FCF"),
        ("ending_cash_usd", "Ending Cash"),
    ]
    scenario_colors = {
        "Downside": THEME["unfavorable"],
        "Base": THEME["total"],
        "Upside": THEME["favorable"],
    }

    fig = go.Figure()
    for _, row in comparison_df.iterrows():
        scen = str(row["scenario"])
        y_vals = [float(row[col]) for col, _ in metrics]
        fig.add_trace(
            go.Bar(
                name=scen,
                x=[label for _, label in metrics],
                y=y_vals,
                marker_color=scenario_colors.get(scen, THEME["purple"]),
                text=[_fmt_usd_compact(v) for v in y_vals],
                textposition="outside",
                textfont={"size": 11, "color": THEME["text"]},
                hovertemplate=f"<b>{scen}</b><br>%{{x}}: $%{{y:,.0f}}<extra></extra>",
            )
        )

    _apply_executive_theme(fig, title=title, y_title="USD", height=440)
    fig.update_layout(barmode="group", hovermode="closest")
    fig.update_yaxes(tickprefix="$", tickformat=",.2s")
    return fig


def build_monte_carlo_fan_chart(
    bands_df: pd.DataFrame,
    metric: str = "cash",
    deterministic_series: pd.Series | None = None,
    title: str | None = None,
) -> go.Figure:
    """build p10 / p50 / p90 fan chart for a selected monte carlo metric."""
    if metric not in MC_METRIC_CONFIG:
        raise ValueError(f"metric must be one of {tuple(MC_METRIC_CONFIG)}, got {metric!r}")

    prefix, y_label = MC_METRIC_CONFIG[metric]
    df = bands_df.sort_values("month_date").reset_index(drop=True)
    x_vals = df["period"].tolist()
    p10 = df[f"{prefix}_p10_usd"].tolist()
    p50 = df[f"{prefix}_p50_usd"].tolist()
    p90 = df[f"{prefix}_p90_usd"].tolist()

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            name="P90 (Upside)",
            x=x_vals,
            y=p90,
            mode="lines",
            line={"color": THEME["favorable"], "width": 1.5, "dash": "dash"},
            hovertemplate="P90: $%{y:,.0f}<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            name="P10 (Downside)",
            x=x_vals,
            y=p10,
            mode="lines",
            line={"color": THEME["unfavorable"], "width": 1.5, "dash": "dash"},
            fill="tonexty",
            fillcolor=THEME["band_fill"],
            hovertemplate="P10: $%{y:,.0f}<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            name="P50 (Median)",
            x=x_vals,
            y=p50,
            mode="lines+markers",
            line={"color": THEME["total"], "width": 3},
            marker={"size": 5},
            hovertemplate="P50: $%{y:,.0f}<extra></extra>",
        )
    )

    if deterministic_series is not None:
        fig.add_trace(
            go.Scatter(
                name="Deterministic Forecast",
                x=x_vals,
                y=[float(v) for v in deterministic_series.tolist()],
                mode="lines",
                line={"color": THEME["accent"], "width": 2, "dash": "dot"},
                hovertemplate="Deterministic: $%{y:,.0f}<extra></extra>",
            )
        )

    chart_title = title or f"Monte Carlo Fan Chart - {y_label} (P10 / P50 / P90)"
    _apply_executive_theme(fig, title=chart_title, y_title="USD", height=440)
    fig.update_yaxes(tickprefix="$", tickformat=",.2s")
    return fig


def build_tornado_chart(
    tornado_df: pd.DataFrame,
    target_label: str = "Cumulative FCF",
    title: str | None = None,
) -> go.Figure:
    """build horizontal oat tornado sensitivity chart sorted with largest spread on top."""
    # reverse ascending order so plotly places the highest-spread driver at the top
    df = tornado_df.sort_values("spread_usd", ascending=True).reset_index(drop=True)
    drivers = df["driver"].tolist()
    downside = df["downside_impact_usd"].tolist()
    upside = df["upside_impact_usd"].tolist()

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            name="Downside Impact",
            y=drivers,
            x=downside,
            orientation="h",
            marker_color=THEME["unfavorable"],
            text=[_fmt_usd_compact(v) for v in downside],
            textposition="outside",
            textfont={"size": 11, "color": THEME["text"]},
            hovertemplate="<b>%{y}</b><br>Downside vs Base: $%{x:,.0f}<extra></extra>",
        )
    )
    fig.add_trace(
        go.Bar(
            name="Upside Impact",
            y=drivers,
            x=upside,
            orientation="h",
            marker_color=THEME["favorable"],
            text=[f"+{_fmt_usd_compact(v)}" if v >= 0 else _fmt_usd_compact(v) for v in upside],
            textposition="outside",
            textfont={"size": 11, "color": THEME["text"]},
            hovertemplate="<b>%{y}</b><br>Upside vs Base: $%{x:,.0f}<extra></extra>",
        )
    )

    chart_title = title or f"OAT Tornado Sensitivity - {target_label} Impact vs Base"
    _apply_executive_theme(fig, title=chart_title, x_title="Delta vs Base (USD)", height=460)
    fig.update_layout(
        barmode="overlay",
        hovermode="closest",
        margin={"l": 195, "r": 64, "t": 78, "b": 64},
    )
    fig.update_xaxes(
        showgrid=True,
        gridcolor=THEME["grid"],
        zeroline=True,
        zerolinecolor=THEME["text"],
        zerolinewidth=1.5,
        tickprefix="$",
        tickformat=",.2s",
    )
    fig.update_yaxes(showgrid=False)
    return fig


def build_unit_economics_chart(
    driver_kpis_df: pd.DataFrame,
    title: str = "Unit Economics Trend by Business Line (LTV / CAC)",
) -> go.Figure:
    """build monthly ltv-to-cac trend by business line weighted by active users."""
    df = driver_kpis_df.copy()
    df["weighted_ltv_cac"] = df["a_ltv_to_cac"] * df["a_active_users"]
    grouped = (
        df.groupby(["period", "month_date", "business_line"], as_index=False)
        .agg(
            weighted_ltv_cac=("weighted_ltv_cac", "sum"),
            active_users=("a_active_users", "sum"),
        )
        .sort_values("month_date")
    )
    grouped["ltv_to_cac"] = grouped["weighted_ltv_cac"] / grouped["active_users"].clip(lower=1.0)

    palette = [THEME["total"], THEME["favorable"], THEME["accent"], THEME["purple"], THEME["cyan"]]
    fig = go.Figure()
    for idx, bl in enumerate(sorted(grouped["business_line"].unique())):
        sub = grouped[grouped["business_line"] == bl]
        fig.add_trace(
            go.Scatter(
                name=bl,
                x=sub["period"].tolist(),
                y=sub["ltv_to_cac"].tolist(),
                mode="lines+markers",
                line={"color": palette[idx % len(palette)], "width": 2.5},
                marker={"size": 5},
                hovertemplate=f"<b>{bl}</b><br>LTV/CAC: %{{y:.2f}}x<extra></extra>",
            )
        )

    _apply_executive_theme(fig, title=title, y_title="LTV / CAC (x)", height=420)
    fig.update_yaxes(ticksuffix="x")
    return fig
