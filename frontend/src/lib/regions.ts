import type { RegionOption } from './types';

export type RegionThemeKey = 'GLOBAL' | 'US' | 'ARG' | 'BR' | 'MEX';

export interface RegionTheme {
  key: RegionThemeKey;
  shortCode: string;
  label: string;
  eyebrow: string;
  telemetry: string;
  accent: string;
  accentDeep: string;
  glowRgb: string;
  strokeColor: string;
}

export const REGION_THEMES: Record<RegionThemeKey, RegionTheme> = {
  GLOBAL: {
    key: 'GLOBAL',
    shortCode: 'All',
    label: 'Global Consolidated',
    eyebrow: 'USD CONSOLIDATED',
    telemetry: 'GLOBAL / USD · Consolidated',
    accent: '#E2211C',
    accentDeep: '#C81D18',
    glowRgb: '200, 29, 24',
    strokeColor: '#E2211C',
  },
  US: {
    key: 'US',
    shortCode: 'US',
    label: 'United States',
    eyebrow: 'UNITED STATES · USD',
    telemetry: 'NYC / USD · 40.69°N 74.04°W',
    accent: '#38BDF8',
    accentDeep: '#0284C7',
    glowRgb: '56, 189, 248',
    strokeColor: '#38BDF8',
  },
  ARG: {
    key: 'ARG',
    shortCode: 'ARG',
    label: 'Argentina',
    eyebrow: 'ARGENTINA · ARS TO USD',
    telemetry: 'BA / ARS · 34.60°S 58.38°W',
    accent: '#7DD3FC',
    accentDeep: '#60A5FA',
    glowRgb: '96, 165, 250',
    strokeColor: '#7DD3FC',
  },
  BR: {
    key: 'BR',
    shortCode: 'BR',
    label: 'Brazil',
    eyebrow: 'BRAZIL · BRL TO USD',
    telemetry: 'RIO / BRL · 22.95°S 43.21°W',
    accent: '#10B981',
    accentDeep: '#059669',
    glowRgb: '16, 185, 129',
    strokeColor: '#10B981',
  },
  MEX: {
    key: 'MEX',
    shortCode: 'MEX',
    label: 'Mexico',
    eyebrow: 'MEXICO · MXN TO USD',
    telemetry: 'MEX / MXN · 20.68°N 88.57°W',
    accent: '#D97706',
    accentDeep: '#C2410C',
    glowRgb: '217, 119, 6',
    strokeColor: '#D97706',
  },
};

/* match warehouse region or currency flexibly by iso code or name */
export function matchRegionThemeKey(region?: string, currency?: string): RegionThemeKey {
  const tokens = `${region ?? ''} ${currency ?? ''}`.toUpperCase();
  if (tokens.includes('USD') || tokens.includes('UNITED STATES') || /\bUS\b/.test(tokens)) {
    return 'US';
  }
  if (tokens.includes('ARS') || tokens.includes('ARGENTINA') || /\bARG\b/.test(tokens)) {
    return 'ARG';
  }
  if (tokens.includes('BRL') || tokens.includes('BRAZIL') || /\bBR\b/.test(tokens)) {
    return 'BR';
  }
  if (tokens.includes('MXN') || tokens.includes('MEXICO') || /\bMEX\b/.test(tokens)) {
    return 'MEX';
  }
  return 'GLOBAL';
}

export function resolveActiveTheme(
  selectedCurrencies: string[],
  allRegions: RegionOption[],
): RegionTheme {
  if (selectedCurrencies.length === 1) {
    const ccy = selectedCurrencies[0];
    const match = allRegions.find((r) => r.currency === ccy);
    const key = matchRegionThemeKey(match?.region, ccy);
    return REGION_THEMES[key];
  }
  return REGION_THEMES.GLOBAL;
}

export function regionShortLabel(opt: RegionOption): string {
  const key = matchRegionThemeKey(opt.region, opt.currency);
  if (key !== 'GLOBAL') {
    return REGION_THEMES[key].shortCode;
  }
  return opt.currency;
}
