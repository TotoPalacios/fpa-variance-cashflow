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
api.py                          -> FastAPI analytics API with bounded LRU response caching & GZip
frontend/                       -> React 19 + Vite + Tailwind obsidian cockpit (3D globe & 5 unified 3-zone tabs)
app.py                          -> 5-tab Streamlit dashboard with live reconciliation checks & CSV exports
```

### Synthetic Dataset Grain
- **Horizon**: 24 historical months (`2025-01` through `2026-12`), deterministic with `DEFAULT_SEED = 42`.
- **Dimensions**: 3 business lines (`Marketplace`, `Payments`, `Merchant Services`) x 4 regions/currencies (`US/USD`, `Argentina/ARS`, `Brazil/BRL`, `Mexico/MXN`) = 288 rows per scenario (`actuals.parquet` and `budget.parquet`).
- **Warehouse Marts**:
  - `mart_monthly_grain`: grain-level actual vs budget join across drivers and P&L lines.
  - `mart_consolidated_monthly`: monthly consolidated USD P&L across all segments and currencies.
  - `mart_driver_kpis`: unit economics and driver KPIs (ARPU, gross margin, LTV proxy, LTV/CAC).

## Mathematical & Accounting Methodology

### 1. Exact PVM + FX Variance Bridge
For each grain $`i`$ within month $`t`$, let $`q`$ be transaction volume, $`p`$ be unit price or unit gross profit in local currency, and $`e = 1 / \text{FX}_{\text{local/USD}}`$ be the USD-per-local translation rate. With monthly volume totals $`Q_{\text{tot},b} = \sum_i q_{ib}`$ and $`Q_{\text{tot},a} = \sum_i q_{ia}`$, budget share $`s_{ib} = q_{ib} / Q_{\text{tot},b}`$, and mix-neutral volume $`\tilde{q}_i = Q_{\text{tot},a} \cdot s_{ib}`$:

```math
\begin{aligned}
\text{Budget}_i            &= q_{ib} \, p_{ib} \, e_{ib} \\
\text{Volume}_i            &= (\tilde{q}_i - q_{ib}) \, p_{ib} \, e_{ib} \\
\text{Mix}_i               &= (q_{ia} - \tilde{q}_i) \, p_{ib} \, e_{ib} \\
\text{Price / Take-Rate}_i &= q_{ia} \, (p_{ia} - p_{ib}) \, e_{ib} \\
\text{FX}_i                &= q_{ia} \, p_{ia} \, (e_{ia} - e_{ib}) \\
\text{Actual}_i            &= q_{ia} \, p_{ia} \, e_{ia}
\end{aligned}
```

Volume, Mix, and Price effects are held at budget FX rates (constant currency), and multi-period aggregations remain strictly time-additive. The engine enforces the exact reconciliation identity within floating-point tolerance $`10^{-6}`$:

```math
\text{Budget} + \text{Volume} + \text{Mix} + \text{Price} + \text{FX} = \text{Actual}
```

### 2. US GAAP Statements & Working Capital Roll-Forward
- **Income Statement**: Taxes are floored at zero so operating losses do not generate instant cash tax refunds.

```math
\begin{aligned}
\text{Gross Profit} &= \text{Net Revenue} - \text{COGS} \\
\text{EBITDA}       &= \text{Gross Profit} - (\text{S\&M} + \text{R\&D} + \text{G\&A}) \\
\text{EBIT}         &= \text{EBITDA} - \text{D\&A} \\
\text{Taxes}        &= \max(0,\, \text{EBIT}) \cdot \tau \\
\text{Net Income}   &= \text{EBIT} - \text{Taxes}
\end{aligned}
```

- **Working Capital & Cash Flow**: An increase in NWC is a cash outflow (higher DSO reduces FCF; higher DPO increases FCF). All identities and inter-period cash continuity are validated within $`10^{-6}`$.

```math
\begin{aligned}
\text{AR}_t           &= \text{Net Revenue}_t \cdot \frac{\text{DSO}_t}{\text{days}_t}, \qquad
\text{AP}_t            = (\text{COGS}_t + \text{Total OpEx}_t) \cdot \frac{\text{DPO}_t}{\text{days}_t} \\
\text{NWC}_t          &= \text{AR}_t - \text{AP}_t, \qquad
\Delta\text{NWC}_t     = \text{NWC}_t - \text{NWC}_{t-1} \\
\text{OCF}_t          &= \text{Net Income}_t + \text{D\&A}_t - \Delta\text{NWC}_t \\
\text{FCF}_t          &= \text{OCF}_t - \text{CapEx}_t \\
\text{Ending Cash}_t  &= \text{Beginning Cash}_t + \text{Net Cash Flow}_t
\end{aligned}
```

### 3. Correlated Monte Carlo & OAT Tornado Sensitivity
- **Cholesky PSD Simulation**: Draws 5 correlated monthly shocks (`fx_shock`, `vol_growth_shock`, `take_rate_shock`, `churn_shock`, `cogs_pct_shock`) using lower-triangular Cholesky decomposition $`\Sigma = L L^\top`$ (with eigenvalue-flooring fallback for positive semi-definite correlation matrices):

```math
\varepsilon_{p,t} = (z_{p,t} L^\top) \odot \sigma, \qquad z_{p,t} \sim \mathcal{N}(0, I_5)
```

Paths are vectorized across `(n_paths, horizon)` (default 5,000 paths, `seed=42`) to compute P10/P50/P90 bands, P10 minimum cash, probability of negative cash, and P10 runway months.
- **OAT Tornado Sensitivity**: Perturbs 8 operational and macro drivers symmetrically one at a time (`Take Rate`, `Monthly Churn`, `Volume Growth`, `FX Rate Shock`, `COGS %`, `CAC`, `DSO`, `DPO`) and ranks them by cumulative FCF or EBITDA spread vs Base.

## Local Setup & Running the Dashboard

```bash
# clone and install python dependencies (dev + fastapi web extras)
git clone https://github.com/TotoPalacios/fpa-variance-cashflow.git
cd fpa-variance-cashflow
pip install -e ".[dev,web]"

# install frontend dependencies
npm --prefix frontend install
```

### React + FastAPI Cockpit (Primary)

Launch both servers and open the browser in one command (Parquet data auto-generates on first run):

```bash
# cross-platform 1-click launcher
python run.py

# or double-click run.bat on Windows
```

Or run the API and Vite dev server manually in two terminals:

```bash
# terminal 1: FastAPI backend on http://127.0.0.1:8000
uvicorn api:app --host 127.0.0.1 --port 8000 --reload

# terminal 2: React/Vite cockpit on http://localhost:5173
npm --prefix frontend run dev
```

### Streamlit Dashboard (Alternative)

```bash
streamlit run app.py
```

Both interfaces expose 5 tabs:
1. **Executive & GAAP Statements** (monthly/quarterly toggle, live `1e-6` identity audit, segment share, quarterly variance, CSV export)
2. **PVM+FX Variance Bridge** (zoomed revenue/gross profit waterfall, live reconciliation residual, business line & currency breakdowns)
3. **Forecast & Scenarios** (driver sliders via `Tune Model`, Base vs Upside vs Downside comparison)
4. **Monte Carlo & Tornado Sensitivity** (5,000-path P10/P50/P90 fan chart, tail liquidity risk metrics, OAT tornado sensitivity)
5. **Unit Economics / Driver KPIs** (weighted ARPU, take rate, churn, LTV/CAC spline trends, segment snapshot)

## Testing & Linting

```bash
# run linter (must return 0 errors)
ruff check .

# run full test suite (warehouse, pvm+fx bridge, gaap statements, forecast, monte carlo, api, charts)
pytest -v

# type-check and build the frontend production bundle
npm --prefix frontend run build
```

## Deployment (Docker / Render)

The repository includes a multi-stage `Dockerfile` and `render.yaml` blueprint that build `frontend/dist` and serve both the React cockpit and `/api/*` from a single FastAPI container (zero CORS setup required).

```bash
# build and run locally on http://localhost:8000
docker build -t fpa-variance-cashflow .
docker run --rm -p 8000:8000 fpa-variance-cashflow
```

To deploy on Render, connect the GitHub repository (`TotoPalacios/fpa-variance-cashflow`) as a Blueprint using `render.yaml` (`healthCheckPath: /health`).

## Dashboard Screenshots

### Hero Showcase (3D Americas Globe)
![Hero Showcase with 3D Americas Globe](docs/screenshots/hero_globe.png)

### Executive & GAAP (Consolidated All View)
![Executive and GAAP Consolidated Cockpit](docs/screenshots/executive_cockpit.png)

### PVM+FX Variance Bridge (US)
![PVM and FX Variance Bridge US View](docs/screenshots/pvm_fx_bridge.png)

### Monte Carlo & Tornado Sensitivity (Argentina)
![Monte Carlo and Tornado Sensitivity Argentina View](docs/screenshots/monte_carlo_tornado.png)

## License

MIT - see [LICENSE](LICENSE).
