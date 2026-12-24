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
  accentText: string;
  glowRgb: string;
  ambientSecondaryRgb?: string;
  strokeColor: string;
  bgImage?: string;
  bgPosition?: string;
  bgOpacity?: number;
  stagePosition?: string;
  stageScale?: number;
  stageOffsetY?: string;
}

export const REGION_THEMES: Record<RegionThemeKey, RegionTheme> = {
  GLOBAL: {
    key: 'GLOBAL',
    shortCode: 'All',
    label: 'Global Consolidated',
    eyebrow: 'USD CONSOLIDATED',
    telemetry: 'GLOBAL / USD · Consolidated',
    accent: '#C81D18',
    accentDeep: '#991512',
    accentText: '#FAFAFA',
    glowRgb: '200, 29, 24',
    strokeColor: '#C81D18',
  },
  US: {
    key: 'US',
    shortCode: 'US',
    label: 'United States',
    eyebrow: 'UNITED STATES · USD',
    telemetry: 'NYC / USD · 40.69°N 74.04°W',
    accent: '#B31942',
    accentDeep: '#0A3161',
    accentText: '#FAFAFA',
    glowRgb: '10, 49, 97',
    ambientSecondaryRgb: '179, 25, 66',
    strokeColor: '#FFFFFF',
    bgImage: '/bg/us.jpg',
    bgPosition: 'right center',
    bgOpacity: 0.78,
    stagePosition: '76% 36%',
    stageScale: 1.05,
    stageOffsetY: '9%',
  },
  ARG: {
    key: 'ARG',
    shortCode: 'ARG',
    label: 'Argentina',
    eyebrow: 'ARGENTINA · ARS TO USD',
    telemetry: 'BA / ARS · 34.60°S 58.38°W',
    accent: '#74ACDF',
    accentDeep: '#4B86BD',
    accentText: '#050507',
    glowRgb: '116, 172, 223',
    strokeColor: '#FFFFFF',
    bgImage: '/bg/arg.jpg',
    bgPosition: 'right center',
    bgOpacity: 0.78,
    stagePosition: '74% 38%',
    stageScale: 1.04,
    stageOffsetY: '7%',
  },
  BR: {
    key: 'BR',
    shortCode: 'BR',
    label: 'Brazil',
    eyebrow: 'BRAZIL · BRL TO USD',
    telemetry: 'RIO / BRL · 22.95°S 43.21°W',
    accent: '#009739',
    accentDeep: '#006B28',
    accentText: '#FAFAFA',
    glowRgb: '0, 151, 57',
    ambientSecondaryRgb: '254, 221, 0',
    strokeColor: '#FEDD00',
    bgImage: '/bg/br.jpg',
    bgPosition: 'right center',
    bgOpacity: 0.8,
    stagePosition: '76% 36%',
    stageScale: 1.05,
    stageOffsetY: '6%',
  },
  MEX: {
    key: 'MEX',
    shortCode: 'MEX',
    label: 'Mexico',
    eyebrow: 'MEXICO · MXN TO USD',
    telemetry: 'MEX / MXN · 20.68°N 88.57°W',
    accent: '#CE1126',
    accentDeep: '#006847',
    accentText: '#FAFAFA',
    glowRgb: '0, 104, 71',
    ambientSecondaryRgb: '206, 17, 38',
    strokeColor: '#FFFFFF',
    bgImage: '/bg/mex.jpg',
    bgPosition: 'right center',
    bgOpacity: 0.8,
    stagePosition: '74% 50%',
    stageScale: 1.04,
    stageOffsetY: '0%',
  },
};

export const REGION_BG_IMAGES: string[] = Object.values(REGION_THEMES)
  .map((t) => t.bgImage)
  .filter((src): src is string => Boolean(src));

// match warehouse region or currency flexibly by iso code or name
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
