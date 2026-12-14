# Project Rules and Agent Instructions

## Tech Stack
- Python 3.13
- Data & Math: numpy, pandas, scipy, duckdb, pyarrow (Parquet)
- UI & Charts: streamlit, plotly
- Quality: pytest, ruff

## Strict Style and Formatting Rules
- Lowercase comments only: every single inline comment and block comment in Python and SQL files must be written in strictly lowercase.
- No long dashes: never use em-dashes or en-dashes anywhere in the codebase, comments, docstrings, UI labels, or README. Always use standard hyphens (-).
- No placeholders or stubbed logic: every calculation, SQL query, chart, and test must be fully implemented and runnable end-to-end.
- Reproducibility: use fixed random seeds everywhere (data generation, Monte Carlo simulations).

## Engineering and Verification Standards
- Modular package layout under `src/fpa_engine/`.
- Enforce strict mathematical reconciliation for PVM + FX variance bridges: `Budget + Volume + Price + Mix + FX == Actual` within floating-point tolerance `1e-6`.
- Enforce strict accounting identities across P&L, Working Capital, and Cash Flow statements (`Beginning Cash + Net Cash Flow == Ending Cash`).
- Zero NaN or infinite values across all DuckDB marts and outputs.
- Before marking any phase complete, run `ruff check .` (must return 0 errors) and `pytest` (must pass 100%).

## Execution Workflow
- Work strictly one phase at a time.
- At the end of each phase, run all required validations, summarize what was built, and stop to wait for user approval and git commit before starting the next phase.