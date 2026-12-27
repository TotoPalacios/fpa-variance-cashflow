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
const MAX_CACHE_ENTRIES = 150;
const requestCache = new Map<string, Promise<unknown>>();

function normalizeList(items: string[] | undefined): string[] | undefined {
  if (items === undefined) return undefined;
  return [...items].sort();
}

function encodeFilterList(items: string[] | undefined): string | undefined {
  if (items === undefined) return undefined;
  const sorted = normalizeList(items) ?? [];
  return sorted.length === 0 ? '__none__' : sorted.join(',');
}

function buildQuery(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) qs.set(k, v);
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

// bounded in-memory promise cache deduplicates strictmode double-fetches and repeat tab/region views
function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const bodyStr = typeof init?.body === 'string' ? init.body : '';
  const cacheKey = `${method}:${path}:${bodyStr}`;

  const existing = requestCache.get(cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
    .then(async (res) => {
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(`api request failed (${res.status}): ${detail}`);
      }
      return (await res.json()) as T;
    })
    .catch((err) => {
      requestCache.delete(cacheKey);
      throw err;
    });

  requestCache.set(cacheKey, pending);
  if (requestCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = requestCache.keys().next().value;
    if (oldestKey !== undefined) {
      requestCache.delete(oldestKey);
    }
  }
  return pending;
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
  const normalized = {
    ...body,
    business_lines: normalizeList(body.business_lines),
    currencies: normalizeList(body.currencies),
  };
  return fetchJson<ForecastResponse>('/api/forecast', {
    method: 'POST',
    body: JSON.stringify(normalized),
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
  const normalized = {
    ...body,
    business_lines: normalizeList(body.business_lines),
    currencies: normalizeList(body.currencies),
  };
  return fetchJson<MonteCarloResponse>('/api/monte-carlo', {
    method: 'POST',
    body: JSON.stringify(normalized),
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
