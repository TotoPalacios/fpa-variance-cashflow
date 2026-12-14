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
