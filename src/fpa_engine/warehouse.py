"""duckdb warehouse views and analytical marts over generated parquet datasets."""

from __future__ import annotations

from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

from fpa_engine.data_gen import generate_and_save

SQL_DIR = Path(__file__).resolve().parent / "sql"


def _load_sql(filename: str) -> str:
    """load a static sql query file relative to this module."""
    return (SQL_DIR / filename).read_text(encoding="utf-8")


class FPAWarehouse:
    """duckdb analytical warehouse querying actuals and budget parquet files."""

    def __init__(
        self,
        data_dir: Path | str = "data",
        db_path: str = ":memory:",
        auto_generate: bool = False,
    ) -> None:
        self.data_dir = Path(data_dir)
        self.actuals_path = self.data_dir / "actuals.parquet"
        self.budget_path = self.data_dir / "budget.parquet"

        if auto_generate and (not self.actuals_path.exists() or not self.budget_path.exists()):
            generate_and_save(output_dir=self.data_dir)

        if not self.actuals_path.exists() or not self.budget_path.exists():
            raise FileNotFoundError(
                f"missing parquet files in {self.data_dir}. run data_gen.generate_and_save first."
            )

        self.conn = duckdb.connect(database=db_path)
        self._register_views_and_marts()

    def _register_views_and_marts(self) -> None:
        """create sql views and analytical marts over the parquet sources."""
        actuals_posix = self.actuals_path.resolve().as_posix().replace("'", "''")
        budget_posix = self.budget_path.resolve().as_posix().replace("'", "''")

        self.conn.execute(
            f"""
            -- raw actuals view from parquet
            create or replace view v_actuals as
            select
                period,
                cast(month_date as date) as month_date,
                quarter,
                business_line,
                region,
                currency,
                active_users,
                churn_rate,
                cac_usd,
                tx_volume,
                avg_ticket_local,
                take_rate,
                fx_rate_local_per_usd,
                cogs_pct,
                gmv_local,
                gmv_usd,
                net_revenue_local,
                net_revenue_usd,
                cogs_usd,
                gross_profit_usd,
                sm_opex_usd,
                rd_opex_usd,
                ga_opex_usd,
                da_usd,
                capex_usd,
                dso_days,
                dpo_days,
                tax_rate
            from read_parquet('{actuals_posix}');
            """
        )

        self.conn.execute(
            f"""
            -- raw budget view from parquet
            create or replace view v_budget as
            select
                period,
                cast(month_date as date) as month_date,
                quarter,
                business_line,
                region,
                currency,
                active_users,
                churn_rate,
                cac_usd,
                tx_volume,
                avg_ticket_local,
                take_rate,
                fx_rate_local_per_usd,
                cogs_pct,
                gmv_local,
                gmv_usd,
                net_revenue_local,
                net_revenue_usd,
                cogs_usd,
                gross_profit_usd,
                sm_opex_usd,
                rd_opex_usd,
                ga_opex_usd,
                da_usd,
                capex_usd,
                dso_days,
                dpo_days,
                tax_rate
            from read_parquet('{budget_posix}');
            """
        )

        self.conn.execute(_load_sql("mart_monthly_grain.sql"))
        self.conn.execute(_load_sql("mart_consolidated_monthly.sql"))
        self.conn.execute(_load_sql("mart_driver_kpis.sql"))

    def query(self, sql: str) -> pd.DataFrame:
        """execute a sql query and return a pandas dataframe."""
        return self.conn.execute(sql).df()

    def get_actuals(self) -> pd.DataFrame:
        """return all rows from v_actuals."""
        return self.query("select * from v_actuals order by month_date, business_line, currency;")

    def get_budget(self) -> pd.DataFrame:
        """return all rows from v_budget."""
        return self.query("select * from v_budget order by month_date, business_line, currency;")

    def get_monthly_grain(self) -> pd.DataFrame:
        """return the joined grain-level actual vs budget mart."""
        return self.query("select * from mart_monthly_grain;")

    def get_consolidated_monthly(self) -> pd.DataFrame:
        """return consolidated monthly pnl mart."""
        return self.query("select * from mart_consolidated_monthly;")

    def get_driver_kpis(self) -> pd.DataFrame:
        """return operational driver kpis mart."""
        return self.query("select * from mart_driver_kpis;")

    def validate_no_nan_or_inf(self) -> dict[str, int]:
        """verify zero nan or infinite values across all warehouse views and marts."""
        views = (
            "v_actuals",
            "v_budget",
            "mart_monthly_grain",
            "mart_consolidated_monthly",
            "mart_driver_kpis",
        )
        issues: dict[str, int] = {}
        for view in views:
            df = self.query(f"select * from {view};")
            null_count = int(df.isna().sum().sum())
            num_df = df.select_dtypes(include=[np.number])
            inf_count = int(np.isinf(num_df.to_numpy()).sum())
            issues[view] = null_count + inf_count
        return issues

    def close(self) -> None:
        """close the duckdb connection."""
        self.conn.close()

    def __enter__(self) -> FPAWarehouse:
        return self

    def __exit__(self, exc_type: object, exc_val: object, exc_tb: object) -> None:
        self.close()
