# FP&A Variance Bridge & Stochastic Cash Flow Engine

Production FP&A analytics engine for driver-based forecasting, exact Price-Volume-Mix + FX variance decomposition, consolidated US GAAP financial statements, and correlated Cholesky Monte Carlo cash flow simulation.

## Architecture

```text
src/fpa_engine/data_gen.py      -> deterministic 24-month actuals & budget Parquet generator (seed=42)
src/fpa_engine/warehouse.py     -> DuckDB analytical warehouse (FPAWarehouse)
src/fpa_engine/sql/*.sql        -> static SQL marts (grain, consolidated monthly P&L, driver KPIs)
src/fpa_engine/variance.py      -> exact PVM + FX variance bridge (revenue & gross profit)
src/fpa_engine/statements.py    -> monthly & quarterly US GAAP P&L, working capital, and cash flow
src/fpa_engine/forecast.py      -> 12-24 month driver-based forecast and Base/Upside/Downside scenarios
src/fpa_engine/monte_carlo.py   -> vectorized Cholesky PSD Monte Carlo simulator & OAT tornado sensitivity
src/fpa_engine/charts.py        -> dark executive Plotly figure builders
app.py                          -> 5-tab Streamlit dashboard with live reconciliation checks & CSV exports
```

### Synthetic Dataset Grain
- **Horizon**: 24 historical months (`2025-01` through `2026-12`), deterministic with `DEFAULT_SEED = 42`.
- **Dimensions**: 3 business lines (`Marketplace`, `Payments`, `Merchant Services`) x 3 regions/currencies (`US/USD`, `Brazil/BRL`, `Mexico/MXN`) = 216 rows per scenario (`actuals.parquet` and `budget.parquet`).
- **Warehouse Marts**:
  - `mart_monthly_grain`: grain-level actual vs budget join across drivers and P&L lines.
  - `mart_consolidated_monthly`: monthly consolidated USD P&L across all segments and currencies.
  - `mart_driver_kpis`: unit economics and driver KPIs (ARPU, gross margin, LTV proxy, LTV/CAC).

## Mathematical & Accounting Methodology

### 1. Exact PVM + FX Variance Bridge
For each grain $i$ within month $t$, let $q$ be transaction volume, $p$ be unit price or unit gross profit in local currency, and $e = 1 / \text{FX}_{\text{local/USD}}$ be the USD-per-local translation rate. With monthly volume totals $Q_{\text{tot},b} = \sum_i q_{ib}$, $Q_{\text{tot},a} = \sum_i q_{ia}$, budget share $s_{ib} = q_{ib} / Q_{\text{tot},b}$, and mix-neutral volume $\tilde{q}_i = Q_{\text{tot},a} \cdot s_{ib}$:

```text
Budget_i            = q_ib * p_ib * e_ib
Volume_i            = (q_tilde_i - q_ib) * p_ib * e_ib
Mix_i               = (q_ia - q_tilde_i) * p_ib * e_ib
Price / Take-Rate_i = q_ia * (p_ia - p_ib) * e_ib
FX_i                = q_ia * p_ia * (e_ia - e_ib)
Actual_i            = q_ia * p_ia * e_ia
```

Volume, Mix, and Price effects are held at budget FX rates (constant currency), and multi-period aggregations remain strictly time-additive. The engine enforces `Budget + Volume + Mix + Price + FX == Actual` within floating-point tolerance `1e-6`.

### 2. US GAAP Statements & Working Capital Roll-Forward
- **Income Statement**: `Gross Profit = Net Revenue - COGS`, `EBITDA = Gross Profit - (S&M + R&D + G&A)`, `EBIT = EBITDA - D&A`, `Taxes = max(0, EBIT) * tax_rate`, `Net Income = EBIT - Taxes`. Taxes are floored at zero so operating losses do not generate instant cash tax refunds.
- **Working Capital**: `AR = Net Revenue * (DSO / days_in_month)`, `AP = (COGS + Total OpEx) * (DPO / days_in_month)`, `NWC = AR - AP`, and `Change in NWC = NWC_t - NWC_{t-1}`. An increase in NWC is a cash outflow (higher DSO reduces FCF; higher DPO increases FCF).
- **Cash Flow & Continuity**: `OCF = Net Income + D&A - Change in NWC`, `FCF = OCF - CapEx`, and `Ending Cash = Beginning Cash + Net Cash Flow`. All identities and inter-period cash continuity are validated within `1e-6`.

### 3. Correlated Monte Carlo & OAT Tornado Sensitivity
- **Cholesky PSD Simulation**: Draws 5 correlated monthly shocks (`fx_shock`, `vol_growth_shock`, `take_rate_shock`, `churn_shock`, `cogs_pct_shock`) using lower-triangular Cholesky decomposition with eigenvalue-flooring fallback for positive semi-definite correlation matrices. Paths are vectorized across `(n_paths, horizon)` (default 5,000 paths, `seed=42`) to compute P10/P50/P90 bands, P10 minimum cash, probability of negative cash, and P10 runway months.
- **OAT Tornado Sensitivity**: Perturbs 8 operational and macro drivers symmetrically one at a time (`Take Rate`, `Monthly Churn`, `Volume Growth`, `FX Rate Shock`, `COGS %`, `CAC`, `DSO`, `DPO`) and ranks them by cumulative FCF or EBITDA spread vs Base.

## Local Setup & Running the Dashboard

```bash
# clone and install in editable mode with dev dependencies
git clone https://github.com/TotoPalacios/fpa-variance-cashflow.git
cd fpa-variance-cashflow
pip install -e ".[dev]"

# launch the streamlit dashboard (auto-generates data/*.parquet on first run)
streamlit run app.py
```

The dashboard includes 5 tabs:
1. **Executive KPIs & GAAP Statements** (monthly/quarterly toggle, live identity checks, CSV export)
2. **PVM+FX Variance Bridge** (revenue/gross profit waterfall, live `1e-6` reconciliation check, segment & currency breakdowns)
3. **Forecast & Scenarios** (custom driver sliders, Base vs Upside vs Downside comparison)
4. **Monte Carlo & Tornado Sensitivity** (P10/P50/P90 fan charts, liquidity risk metrics, OAT tornado chart)
5. **Driver KPIs / Unit Economics** (weighted ARPU, take rate, churn, LTV/CAC trends)

## Testing & Linting

```bash
# run linter (must return 0 errors)
ruff check .

# run full test suite (warehouse, pvm+fx bridge, gaap statements, forecast, monte carlo, charts, app smoke)
pytest -v
```

## Dashboard Screenshots

To add screenshots later, save PNG captures under `docs/screenshots/` and embed them here with standard Markdown image links (for example, `![Executive Summary](docs/screenshots/executive_summary.png)`).

## License

MIT - see [LICENSE](LICENSE).
