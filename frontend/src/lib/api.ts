import type {
  ExecutiveResponse,
  ForecastAssumptions,
  ForecastResponse,
  MetadataResponse,
  MonteCarloResponse,
  UnitEconomicsResponse,
  VarianceResponse,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

function encodeFilterList(items: string[] | undefined): string | undefined {
  if (items === undefined) return undefined;
  return items.length === 0 ? '__none__' : items.join(',');
}

function buildQuery(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) qs.set(k, v);
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`api request failed (${res.status}): ${detail}`);
  }
  return (await res.json()) as T;
}

export function fetchMetadata(): Promise<MetadataResponse> {
  return fetchJson<MetadataResponse>('/api/metadata');
}

export function fetchExecutive(params: {
  startPeriod?: string;
  endPeriod?: string;
  businessLines?: string[];
  currencies?: string[];
}): Promise<ExecutiveResponse> {
  const q = buildQuery({
    start_period: params.startPeriod,
    end_period: params.endPeriod,
    business_lines: encodeFilterList(params.businessLines),
    currencies: encodeFilterList(params.currencies),
  });
  return fetchJson<ExecutiveResponse>(`/api/executive${q}`);
}

export function fetchVariance(params: {
  startPeriod?: string;
  endPeriod?: string;
  businessLines?: string[];
  currencies?: string[];
  metric: 'revenue' | 'gross_profit';
}): Promise<VarianceResponse> {
  const q = buildQuery({
    start_period: params.startPeriod,
    end_period: params.endPeriod,
    business_lines: encodeFilterList(params.businessLines),
    currencies: encodeFilterList(params.currencies),
    metric: params.metric,
  });
  return fetchJson<VarianceResponse>(`/api/variance${q}`);
}

export function postForecast(body: {
  business_lines?: string[];
  currencies?: string[];
  preset?: string;
  assumptions?: ForecastAssumptions;
}): Promise<ForecastResponse> {
  return fetchJson<ForecastResponse>('/api/forecast', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function postMonteCarlo(body: {
  business_lines?: string[];
  currencies?: string[];
  assumptions?: ForecastAssumptions;
  n_paths: number;
  seed: number;
  tornado_target: 'fcf' | 'ebitda';
}): Promise<MonteCarloResponse> {
  return fetchJson<MonteCarloResponse>('/api/monte-carlo', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchUnitEconomics(params: {
  startPeriod?: string;
  endPeriod?: string;
  businessLines?: string[];
  currencies?: string[];
}): Promise<UnitEconomicsResponse> {
  const q = buildQuery({
    start_period: params.startPeriod,
    end_period: params.endPeriod,
    business_lines: encodeFilterList(params.businessLines),
    currencies: encodeFilterList(params.currencies),
  });
  return fetchJson<UnitEconomicsResponse>(`/api/unit-economics${q}`);
}
