export interface RegionOption {
  region: string;
  currency: string;
}

export interface ForecastAssumptions {
  horizon_months: number;
  take_rate_bps_delta: number;
  churn_bps_delta: number;
  cac_pct_delta: number;
  dso_days_delta: number;
  dpo_days_delta: number;
  fx_shock_pct: number;
  volume_growth_annual: number;
  cogs_bps_delta: number;
  opex_growth_annual: number;
}

export interface MetadataResponse {
  periods: string[];
  quarters: string[];
  business_lines: string[];
  regions: RegionOption[];
  default_assumptions: ForecastAssumptions;
  scenario_presets: Record<string, ForecastAssumptions>;
  mc_defaults: {
    n_paths: number;
    seed: number;
  };
  warehouse_audit: {
    passed: boolean;
    total_nan_inf: number;
    views: Record<string, number>;
  };
}

export interface StatementCheck {
  passed: boolean;
  tolerance: number;
  max_residual: number;
  checks: Record<string, number>;
  error: string;
}

export interface StatementRow {
  period?: string;
  quarter?: string;
  month_date: string;
  gmv_usd: number;
  net_revenue_usd: number;
  cogs_usd: number;
  gross_profit_usd: number;
  gross_margin_pct: number;
  sm_opex_usd: number;
  rd_opex_usd: number;
  ga_opex_usd: number;
  total_opex_usd: number;
  ebitda_usd: number;
  ebitda_margin_pct: number;
  da_usd: number;
  ebit_usd: number;
  taxes_usd: number;
  net_income_usd: number;
  net_margin_pct: number;
  ar_usd: number;
  ap_usd: number;
  nwc_usd: number;
  change_in_nwc_usd: number;
  ocf_usd: number;
  capex_usd: number;
  fcf_usd: number;
  net_cash_flow_usd: number;
  cash_conversion_ratio: number;
  beginning_cash_usd: number;
  ending_cash_usd: number;
  budget_net_revenue_usd?: number;
}

export interface SegmentShareRow {
  segment: string;
  revenue_usd: number;
  share_pct: number;
}

export interface QuarterlyVarianceRow {
  quarter: string;
  label: string;
  actual_usd: number;
  budget_usd: number;
  variance_pct: number;
}

export interface ExecutiveResponse {
  empty: boolean;
  message?: string;
  kpis: {
    net_revenue_usd: number;
    budget_revenue_usd: number;
    revenue_variance_usd: number;
    revenue_variance_pct: number;
    mom_growth_pct?: number;
    gross_profit_usd: number;
    gross_profit_variance_pct: number;
    gross_margin_pct: number;
    ebitda_usd: number;
    ebitda_margin_pct: number;
    fcf_usd: number;
    cash_conversion_ratio: number;
    ending_cash_usd: number;
  } | null;
  reconciliation: {
    passed: boolean;
    tolerance: number;
    max_residual: number;
    monthly: StatementCheck;
    quarterly: StatementCheck;
    warehouse_nan_inf: number;
  } | null;
  monthly_statements: StatementRow[];
  quarterly_statements: StatementRow[];
  segment_share?: SegmentShareRow[];
  quarterly_variance?: QuarterlyVarianceRow[];
  local_entities_count?: number;
}

export interface WaterfallStep {
  step: string;
  amount_usd: number;
  measure: 'absolute' | 'relative' | 'total';
}

export interface BridgeSummaryRow {
  business_line?: string;
  currency?: string;
  budget_usd: number;
  volume_effect_usd: number;
  mix_effect_usd: number;
  price_effect_usd: number;
  fx_effect_usd: number;
  actual_usd: number;
  total_variance_usd: number;
  reconciliation_diff_usd: number;
}

export interface VarianceResponse {
  empty: boolean;
  message?: string;
  metric: 'revenue' | 'gross_profit';
  reconciliation: {
    passed: boolean;
    tolerance: number;
    max_grain_residual: number;
    summary_residual: number;
    max_residual: number;
  } | null;
  summary: BridgeSummaryRow | null;
  waterfall: WaterfallStep[];
  by_business_line: BridgeSummaryRow[];
  by_currency: BridgeSummaryRow[];
  grain: Record<string, string | number>[];
}

export interface ScenarioRow {
  scenario: string;
  cumulative_revenue_usd: number;
  cumulative_ebitda_usd: number;
  ebitda_margin_pct: number;
  cumulative_fcf_usd: number;
  cash_conversion_ratio: number;
  ending_cash_usd: number;
}

export interface ForecastResponse {
  empty: boolean;
  message?: string;
  assumptions: ForecastAssumptions | null;
  kpis: {
    horizon_months: number;
    cumulative_revenue_usd: number;
    revenue_vs_trailing_pct: number;
    cumulative_ebitda_usd: number;
    ebitda_margin_pct: number;
    ebitda_vs_trailing_pct: number;
    cumulative_fcf_usd: number;
    fcf_vs_trailing_pct: number;
    opening_cash_usd: number;
    ending_cash_usd: number;
    cash_change_pct: number;
  } | null;
  reconciliation: StatementCheck | null;
  monthly_statement: StatementRow[];
  scenario_comparison: ScenarioRow[];
}

export interface MonteCarloBandRow {
  period: string;
  month_date: string;
  rev_p10_usd: number;
  rev_p50_usd: number;
  rev_p90_usd: number;
  rev_det_usd: number;
  ebitda_p10_usd: number;
  ebitda_p50_usd: number;
  ebitda_p90_usd: number;
  ebitda_det_usd: number;
  fcf_p10_usd: number;
  fcf_p50_usd: number;
  fcf_p90_usd: number;
  fcf_det_usd: number;
  cash_p10_usd: number;
  cash_p50_usd: number;
  cash_p90_usd: number;
  cash_det_usd: number;
}

export interface TornadoRow {
  driver: string;
  field: string;
  target: string;
  base_value_usd: number;
  minus_shock_value_usd: number;
  plus_shock_value_usd: number;
  downside_impact_usd: number;
  upside_impact_usd: number;
  spread_usd: number;
}

export interface MonteCarloResponse {
  empty: boolean;
  message?: string;
  summary: {
    n_paths: number;
    horizon_months: number;
    opening_cash_usd: number;
    p10_ending_cash_usd: number;
    p50_ending_cash_usd: number;
    p90_ending_cash_usd: number;
    p10_min_cash_usd: number;
    p10_cum_fcf_usd: number;
    p50_cum_fcf_usd: number;
    p90_cum_fcf_usd: number;
    prob_negative_cash: number;
    p10_runway_months: number;
  } | null;
  bands: MonteCarloBandRow[];
  tornado: TornadoRow[];
  tornado_target: 'fcf' | 'ebitda';
}

export interface UnitEconomicsResponse {
  empty: boolean;
  message?: string;
  latest_period: string | null;
  kpis: {
    active_users: number;
    weighted_arpu_usd: number;
    weighted_take_rate: number;
    weighted_churn_rate: number;
    weighted_ltv_to_cac: number;
  } | null;
  ltv_cac_trend: Record<string, string | number>[];
  segment_summary: {
    business_line: string;
    region: string;
    currency: string;
    avg_active_users: number;
    actual_arpu_usd: number;
    budget_arpu_usd: number;
    actual_take_rate: number;
    actual_churn_rate: number;
    actual_cac_usd: number;
    actual_ltv_proxy_usd: number;
    actual_ltv_to_cac: number;
  }[];
  rows: Record<string, string | number>[];
}
