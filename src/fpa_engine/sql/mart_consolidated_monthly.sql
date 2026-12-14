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
