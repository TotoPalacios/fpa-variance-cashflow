"""duckdb warehouse views and analytical marts over generated parquet datasets."""

from __future__ import annotations

from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

from fpa_engine.data_gen import generate_and_save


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

        self.conn.execute(
            """
            -- grain-level actual vs budget mart
            create or replace view mart_monthly_grain as
            select
                a.period,
                a.month_date,
                a.quarter,
                a.business_line,
                a.region,
                a.currency,
                a.active_users as a_active_users,
                b.active_users as b_active_users,
                a.churn_rate as a_churn_rate,
                b.churn_rate as b_churn_rate,
                a.cac_usd as a_cac_usd,
                b.cac_usd as b_cac_usd,
                a.tx_volume as a_tx_volume,
                b.tx_volume as b_tx_volume,
                a.avg_ticket_local as a_avg_ticket_local,
                b.avg_ticket_local as b_avg_ticket_local,
                a.take_rate as a_take_rate,
                b.take_rate as b_take_rate,
                a.fx_rate_local_per_usd as a_fx_rate_local_per_usd,
                b.fx_rate_local_per_usd as b_fx_rate_local_per_usd,
                a.cogs_pct as a_cogs_pct,
                b.cogs_pct as b_cogs_pct,
                a.gmv_usd as a_gmv_usd,
                b.gmv_usd as b_gmv_usd,
                a.net_revenue_usd as a_net_revenue_usd,
                b.net_revenue_usd as b_net_revenue_usd,
                a.cogs_usd as a_cogs_usd,
                b.cogs_usd as b_cogs_usd,
                a.gross_profit_usd as a_gross_profit_usd,
                b.gross_profit_usd as b_gross_profit_usd,
                (a.net_revenue_usd - b.net_revenue_usd) as rev_variance_usd,
                (a.gross_profit_usd - b.gross_profit_usd) as gp_variance_usd,
                a.sm_opex_usd as a_sm_opex_usd,
                b.sm_opex_usd as b_sm_opex_usd,
                a.rd_opex_usd as a_rd_opex_usd,
                b.rd_opex_usd as b_rd_opex_usd,
                a.ga_opex_usd as a_ga_opex_usd,
                b.ga_opex_usd as b_ga_opex_usd,
                a.da_usd as a_da_usd,
                b.da_usd as b_da_usd,
                a.capex_usd as a_capex_usd,
                b.capex_usd as b_capex_usd,
                a.dso_days as a_dso_days,
                b.dso_days as b_dso_days,
                a.dpo_days as a_dpo_days,
                b.dpo_days as b_dpo_days,
                a.tax_rate as tax_rate
            from v_actuals a
            inner join v_budget b
                on a.period = b.period
                and a.business_line = b.business_line
                and a.currency = b.currency
            order by a.month_date, a.business_line, a.currency;
            """
        )

        self.conn.execute(
            """
            -- consolidated monthly pnl mart across all segments and currencies
            create or replace view mart_consolidated_monthly as
            select
                period,
                month_date,
                quarter,
                sum(a_gmv_usd) as a_gmv_usd,
                sum(b_gmv_usd) as b_gmv_usd,
                sum(a_net_revenue_usd) as a_net_revenue_usd,
                sum(b_net_revenue_usd) as b_net_revenue_usd,
                sum(a_cogs_usd) as a_cogs_usd,
                sum(b_cogs_usd) as b_cogs_usd,
                sum(a_gross_profit_usd) as a_gross_profit_usd,
                sum(b_gross_profit_usd) as b_gross_profit_usd,
                sum(a_gross_profit_usd) / nullif(sum(a_net_revenue_usd), 0.0) as a_gross_margin_pct,
                sum(b_gross_profit_usd) / nullif(sum(b_net_revenue_usd), 0.0) as b_gross_margin_pct,
                sum(a_sm_opex_usd + a_rd_opex_usd + a_ga_opex_usd) as a_total_opex_usd,
                sum(b_sm_opex_usd + b_rd_opex_usd + b_ga_opex_usd) as b_total_opex_usd,
                sum(a_gross_profit_usd) - sum(a_sm_opex_usd + a_rd_opex_usd + a_ga_opex_usd)
                    as a_ebitda_usd,
                sum(b_gross_profit_usd) - sum(b_sm_opex_usd + b_rd_opex_usd + b_ga_opex_usd)
                    as b_ebitda_usd,
                sum(a_da_usd) as a_da_usd,
                sum(b_da_usd) as b_da_usd,
                sum(a_capex_usd) as a_capex_usd,
                sum(b_capex_usd) as b_capex_usd
            from mart_monthly_grain
            group by period, month_date, quarter
            order by month_date;
            """
        )

        self.conn.execute(
            """
            -- operational unit economics and driver kpi mart
            create or replace view mart_driver_kpis as
            select
                period,
                month_date,
                quarter,
                business_line,
                region,
                currency,
                a_active_users,
                b_active_users,
                a_churn_rate,
                b_churn_rate,
                a_cac_usd,
                b_cac_usd,
                a_take_rate,
                b_take_rate,
                a_net_revenue_usd / nullif(a_active_users, 0.0) as a_arpu_usd,
                b_net_revenue_usd / nullif(b_active_users, 0.0) as b_arpu_usd,
                a_gross_profit_usd / nullif(a_net_revenue_usd, 0.0) as a_gross_margin_pct,
                b_gross_profit_usd / nullif(b_net_revenue_usd, 0.0) as b_gross_margin_pct,
                (a_net_revenue_usd / nullif(a_active_users, 0.0))
                    * (a_gross_profit_usd / nullif(a_net_revenue_usd, 0.0))
                    / nullif(a_churn_rate, 0.0) as a_ltv_proxy_usd,
                ((a_net_revenue_usd / nullif(a_active_users, 0.0))
                    * (a_gross_profit_usd / nullif(a_net_revenue_usd, 0.0))
                    / nullif(a_churn_rate, 0.0))
                    / nullif(a_cac_usd, 0.0) as a_ltv_to_cac
            from mart_monthly_grain
            order by month_date, business_line, currency;
            """
        )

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
