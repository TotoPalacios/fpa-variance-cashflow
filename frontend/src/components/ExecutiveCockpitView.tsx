import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  downloadCsv,
  formatPct,
  formatSignedPct,
  formatUsdCompact,
  formatUsdExact,
} from '../lib/format';
import {
  LANDMARK_VIEWPORT_CONFIG,
  type RegionTheme,
} from '../lib/regions';
import type {
  ExecutiveResponse,
  QuarterlyVarianceRow,
  SegmentShareRow,
  StatementRow,
} from '../lib/types';

interface ExecutiveCockpitViewProps {
  theme: RegionTheme;
  execData: ExecutiveResponse;
  activePreset: string;
  execCadence: 'monthly' | 'quarterly';
  onChangeCadence: (cadence: 'monthly' | 'quarterly') => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SEGMENT_COLORS = ['#6FC4DE', '#518FA8', '#8E9AA6', '#5BB5D5'];

function formatMonthLabel(period?: string): string {
  if (!period) return '';
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return period;
  return `${MONTH_NAMES[idx]} ${y}`;
}

function formatAxisMonth(period?: string): string {
  if (!period) return '';
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return period;
  if (idx === 0) return `${MONTH_NAMES[idx]} '${y.slice(2)}`;
  if (idx === 11) return `${MONTH_NAMES[idx]} '${y.slice(2)}`;
  return MONTH_NAMES[idx];
}

function formatCompactMillions(v: number): string {
  if (Math.abs(v) >= 1_000_000) {
    const m = v / 1_000_000;
    return m === Math.round(m) ? `$${m.toFixed(0)}M` : `$${m.toFixed(1)}M`;
  }
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

// build smooth cubic bezier spline path using catmull-rom to cubic conversion
function buildSmoothSpline(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function SparklineArea({
  values,
  color,
  id,
}: {
  values: number[];
  color: string;
  id: string;
}) {
  const w = 128;
  const h = 44;
  const padX = 4;
  const padY = 6;

  if (values.length < 2) {
    return <div className="h-[44px] w-full" />;
  }

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 1e-6);

  const pts = values.map((v, idx) => ({
    x: padX + (idx / (values.length - 1)) * (w - padX * 2),
    y: padY + (1 - (v - minVal) / span) * (h - padY * 2),
  }));

  const lineD = buildSmoothSpline(pts);
  const last = pts[pts.length - 1];
  const areaD = `${lineD} L ${last.x.toFixed(2)} ${h} L ${pts[0].x.toFixed(2)} ${h} Z`;
  const gradId = `spark-grad-${id}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[44px] w-full overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.22} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path
        d={lineD}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r={5} fill={color} fillOpacity={0.28} />
      <circle cx={last.x} cy={last.y} r={2.3} fill={color} />
    </svg>
  );
}

function GlassKpiSparkCard({
  label,
  value,
  subtitle,
  subtitleColor,
  sparkValues,
  sparkColor,
  sparkId,
}: {
  label: string;
  value: string;
  subtitle: string;
  subtitleColor: string;
  sparkValues: number[];
  sparkColor: string;
  sparkId: string;
}) {
  return (
    <div className="liquid-glass-8 flex flex-1 items-center justify-between gap-2 px-4 py-3">
      <div className="min-w-0 flex-[0_0_56%]">
        <div className="truncate text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#9AA3B2]">
          {label}
        </div>
        <div className="font-mono-num mt-1 text-[25px] leading-tight font-bold tracking-[-0.02em] text-[#F4F6F9] xl:text-[27px]">
          {value}
        </div>
        <div
          className="font-mono-num mt-1 truncate text-[11px]"
          style={{ color: subtitleColor }}
        >
          {subtitle}
        </div>
      </div>
      <div className="flex min-w-0 flex-[0_0_44%] items-center justify-end">
        <SparklineArea values={sparkValues} color={sparkColor} id={sparkId} />
      </div>
    </div>
  );
}

interface MainTooltipPayloadItem {
  payload?: StatementRow;
}

function MainTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: MainTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const row = payload[0].payload;
  return (
    <div
      className="font-mono-num rounded-xl px-3.5 py-2.5 text-xs backdrop-blur-md"
      style={{
        backgroundColor: 'rgba(12, 14, 18, 0.88)',
        border: 'none',
        boxShadow: 'none',
      }}
    >
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-300">
        {formatMonthLabel(label)}
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[#9AA3B2]">
            <span className="h-2 w-2 rounded-full bg-[#5BB5D5]" />
            Net Revenue
          </span>
          <span className="text-[#F4F6F9]">{formatUsdExact(row.net_revenue_usd)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[#9AA3B2]">
            <span className="h-2 w-2 rounded-full bg-[#E25D52]" />
            EBITDA
          </span>
          <span className="text-[#F4F6F9]">{formatUsdExact(row.ebitda_usd)}</span>
        </div>
        {typeof row.budget_net_revenue_usd === 'number' && (
          <div className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-[#9AA3B2]">
              <span className="h-0.5 w-2.5 bg-slate-300/45" />
              Budget
            </span>
            <span className="text-zinc-300">{formatUsdExact(row.budget_net_revenue_usd)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function SegmentStackedBar({ rows }: { rows: SegmentShareRow[] }) {
  if (!rows.length) {
    return <div className="text-[11px] text-[#7B8494]">No segment data</div>;
  }

  return (
    <div className="flex h-full flex-col justify-center">
      {/* labels resting neatly above each slice */}
      <div className="mb-2 flex w-full gap-[2px]">
        {rows.map((row) => (
          <div
            key={row.segment}
            style={{ width: `${Math.max(row.share_pct * 100, 8)}%` }}
            className="truncate text-[9.5px] font-medium tracking-[0.02em] text-[#9AA3B2]"
            title={row.segment}
          >
            {row.segment}
          </div>
        ))}
      </div>

      {/* thick rounded pill-like 100% stacked bar */}
      <div className="flex h-[26px] w-full gap-[2px] overflow-hidden rounded-lg">
        {rows.map((row, idx) => {
          const pct = Math.max(row.share_pct * 100, 0);
          const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
          const textDark = idx === 0;
          return (
            <div
              key={row.segment}
              title={`${row.segment}: ${formatUsdExact(row.revenue_usd)} (${pct.toFixed(1)}%)`}
              style={{
                width: `${pct}%`,
                backgroundColor: color,
              }}
              className={`font-mono-num flex h-full items-center justify-center rounded-sm text-[11px] font-semibold transition-all duration-300 ${
                textDark ? 'text-[#071018]' : 'text-[#F4F6F9]'
              }`}
            >
              {pct >= 12 ? `${pct.toFixed(0)}%` : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QuarterlyVarianceBars({ rows }: { rows: QuarterlyVarianceRow[] }) {
  if (!rows.length) {
    return <div className="text-[11px] text-[#7B8494]">No quarterly variance</div>;
  }

  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.variance_pct)), 0.015);
  const barAreaHalfPx = 30;

  return (
    <div className="flex h-full flex-col justify-end">
      <div className="relative grid flex-1 grid-cols-4 items-center gap-3 pt-4 pb-1">
        {/* subtle horizontal zero baseline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-0 top-1/2 h-[1px]"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.18)' }}
        />

        {rows.map((row) => {
          const isPos = row.variance_pct >= 0;
          const barH = Math.max(Math.round((Math.abs(row.variance_pct) / maxAbs) * barAreaHalfPx), 4);
          const color = isPos ? '#5BB5D5' : '#E05A5A';

          return (
            <div key={row.quarter} className="relative flex h-full flex-col items-center justify-center">
              <div className="relative flex h-[78px] w-full items-center justify-center">
                {isPos ? (
                  <div
                    className="absolute bottom-1/2 flex flex-col items-center"
                    style={{ marginBottom: '0px' }}
                  >
                    <span
                      className="font-mono-num mb-1 text-[10px] font-medium"
                      style={{ color }}
                    >
                      {formatSignedPct(row.variance_pct, 1)}
                    </span>
                    <div
                      className="w-5 rounded-t-[4px] transition-all duration-300"
                      style={{ height: `${barH}px`, backgroundColor: color }}
                    />
                  </div>
                ) : (
                  <div
                    className="absolute top-1/2 flex flex-col items-center"
                    style={{ marginTop: '0px' }}
                  >
                    <div
                      className="w-5 rounded-b-[4px] transition-all duration-300"
                      style={{ height: `${barH}px`, backgroundColor: color }}
                    />
                    <span
                      className="font-mono-num mt-1 text-[10px] font-medium"
                      style={{ color }}
                    >
                      {formatSignedPct(row.variance_pct, 1)}
                    </span>
                  </div>
                )}
              </div>
              <div className="font-mono-num mt-0.5 text-[10px] text-[#7B8494]">
                {row.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ExecutiveCockpitView({
  theme,
  execData,
  activePreset,
  execCadence,
  onChangeCadence,
}: ExecutiveCockpitViewProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const cfg = LANDMARK_VIEWPORT_CONFIG[theme.key];
  const monthly = useMemo(() => execData.monthly_statements ?? [], [execData.monthly_statements]);
  const kpis = execData.kpis;

  const yearRangeLabel = useMemo(() => {
    if (!monthly.length) return '';
    const first = (monthly[0].period ?? '').slice(0, 4);
    const last = (monthly[monthly.length - 1].period ?? '').slice(0, 4);
    return first === last ? first : `${first} - ${last}`;
  }, [monthly]);

  const peakRevRow = useMemo(() => {
    if (!monthly.length) return null;
    return monthly.reduce((best, cur) =>
      cur.net_revenue_usd > best.net_revenue_usd ? cur : best,
    );
  }, [monthly]);

  const latestRevRow = monthly.length ? monthly[monthly.length - 1] : null;
  const lastIdx = Math.max(monthly.length - 1, 0);

  // multi-stop smoothstep perimeter mask eliminating hard edges and mach banding
  const t1 = Math.max(4, Math.round(cfg.maskLeftTransparentPct * 0.5));
  const t2 = cfg.maskLeftTransparentPct;
  const t3 = Math.round((cfg.maskLeftTransparentPct + cfg.maskLeftSolidPct) * 0.45);
  const t4 = Math.round((cfg.maskLeftTransparentPct + cfg.maskLeftSolidPct) * 0.72);
  const t5 = cfg.maskLeftSolidPct;
  const maskCss = `linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.04) 4%, rgba(0,0,0,0.16) 9%, rgba(0,0,0,0.42) 15%, rgba(0,0,0,0.76) 21%, rgba(0,0,0,1) 26%, rgba(0,0,0,1) 88%, rgba(0,0,0,0.65) 95%, rgba(0,0,0,0) 100%), linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(0,0,0,0.05) ${t1}%, rgba(0,0,0,0.18) ${t2}%, rgba(0,0,0,0.45) ${t3}%, rgba(0,0,0,0.78) ${t4}%, rgba(0,0,0,1) ${t5}%, rgba(0,0,0,1) 96%, rgba(0,0,0,0.85) 100%)`;

  const revSeries = monthly.map((r) => r.net_revenue_usd);
  const ebitdaSeries = monthly.map((r) => r.ebitda_usd);
  const gpSeries = monthly.map((r) => r.gross_profit_usd);
  const fcfSeries = monthly.map((r) => r.fcf_usd);
  const cashSeries = monthly.map((r) => r.ending_cash_usd);

  const ytdVar = kpis?.revenue_variance_pct ?? 0;
  const momGrowth = kpis?.mom_growth_pct ?? 0;

  return (
    <div className="relative w-full bg-[#050507]">
      {/* single-viewport widescreen 3-zone executive cockpit */}
      <div className="relative w-full overflow-x-clip lg:h-[calc(100vh-88px)] lg:min-h-[600px]">
        {/* single unified ambient sky bloom in primary region hue (no competing secondary wash) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 bottom-0 left-0 z-0"
          style={{
            background: `radial-gradient(ellipse 56% 78% at 80% 48%, rgba(${theme.glowRgb}, 0.11) 0%, rgba(${theme.glowRgb}, 0.04) 48%, rgba(5, 5, 7, 0) 80%)`,
            transition: reducedMotion ? 'none' : 'background 500ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

        {/* zone 3: seamless frameless cad landmark backdrop with per-country optical centering */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 bottom-0 z-0 hidden w-[46vw] overflow-hidden select-none lg:block"
          style={{
            mixBlendMode: 'screen',
          }}
        >
          <AnimatePresence mode="wait">
            {theme.bgImage ? (
              <motion.div
                key={theme.key}
                className="absolute inset-0"
                style={{
                  maskImage: maskCss,
                  WebkitMaskImage: maskCss,
                  maskComposite: 'intersect',
                  WebkitMaskComposite: 'source-in',
                }}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 10 }}
                animate={reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
                exit={
                  reducedMotion
                    ? { opacity: 0, transition: { duration: 0.22 } }
                    : {
                        opacity: 0,
                        x: -6,
                        transition: { duration: 0.28, ease: [0.4, 0, 1, 1] },
                      }
                }
                transition={{ duration: reducedMotion ? 0.22 : 0.5, ease: EASE_OUT_EXPO }}
              >
                <div
                  style={{
                    position: 'absolute',
                    bottom: `${cfg.bottomOffsetPx}px`,
                    // map viewport target_x_vw into local coordinates inside the right 46vw container
                    left: `${((cfg.targetXVw - 54) / 46) * 100}%`,
                    height: `${cfg.heightVh}vh`,
                    transform: `translateX(-${cfg.focalXPct}%)`,
                  }}
                >
                  <img
                    src={theme.bgImage}
                    alt=""
                    decoding="async"
                    style={{
                      display: 'block',
                      height: '100%',
                      width: 'auto',
                      maxWidth: 'none',
                      opacity: 0.96,
                      filter: 'saturate(0.88) contrast(1.06)',
                    }}
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="GLOBAL"
                className="relative h-full w-full"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
                  backgroundSize: '48px 48px',
                  maskImage: maskCss,
                  WebkitMaskImage: maskCss,
                  maskComposite: 'intersect',
                  WebkitMaskComposite: 'source-in',
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: reducedMotion ? 0.2 : 0.5, ease: EASE_OUT_EXPO }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* faint unboxed regional micro-telemetry in top-right dark sky */}
        <div
          aria-hidden="true"
          className="font-mono-num pointer-events-none absolute top-3 right-6 z-10 hidden text-right text-[9.5px] leading-relaxed tracking-[0.14em] uppercase lg:block"
          style={{
            color: 'rgba(203, 213, 225, 0.42)',
            background: 'transparent',
            border: 'none',
          }}
        >
          <div>{activePreset.toUpperCase()} SCENARIO ACTIVE</div>
          <div>LOCAL ENTITIES: {execData.local_entities_count ?? 0}</div>
        </div>

        {/* 3-zone foreground grid: left kpis (~23%) | center analytics (~50%) | open landmark (~27%) */}
        <div className="relative z-10 grid h-full w-full grid-cols-1 gap-3.5 px-6 pt-3 pb-5 lg:grid-cols-[minmax(268px,23%)_minmax(520px,50%)_1fr]">
          {/* zone 1: vertical stack of 5 equal-height borderless 8% glass kpi cards */}
          <div className="flex h-full flex-col gap-3">
            <GlassKpiSparkCard
              label="Net Revenue (USD)"
              value={kpis ? formatUsdCompact(kpis.net_revenue_usd) : '...'}
              subtitle={kpis ? `${formatSignedPct(kpis.revenue_variance_pct)} vs Budget` : ''}
              subtitleColor={ytdVar >= 0 ? '#46C993' : '#E05A5A'}
              sparkValues={revSeries}
              sparkColor={ytdVar >= 0 ? '#46C993' : '#E06363'}
              sparkId="rev"
            />
            <GlassKpiSparkCard
              label="EBITDA"
              value={kpis ? formatUsdCompact(kpis.ebitda_usd) : '...'}
              subtitle={kpis ? `${formatPct(kpis.ebitda_margin_pct)} Margin` : ''}
              subtitleColor="#46C993"
              sparkValues={ebitdaSeries}
              sparkColor="#46C993"
              sparkId="ebitda"
            />
            <GlassKpiSparkCard
              label="Gross Profit"
              value={kpis ? formatUsdCompact(kpis.gross_profit_usd) : '...'}
              subtitle={kpis ? `${formatPct(kpis.gross_margin_pct)} GM` : ''}
              subtitleColor="#9AA3B2"
              sparkValues={gpSeries}
              sparkColor="#6DA7C2"
              sparkId="gp"
            />
            <GlassKpiSparkCard
              label="Free Cash Flow"
              value={kpis ? formatUsdCompact(kpis.fcf_usd) : '...'}
              subtitle={kpis ? `${formatPct(kpis.cash_conversion_ratio, 0)} FCF/EBITDA` : ''}
              subtitleColor="#9AA3B2"
              sparkValues={fcfSeries}
              sparkColor="#8A99A8"
              sparkId="fcf"
            />
            <GlassKpiSparkCard
              label="Ending Cash"
              value={kpis ? formatUsdCompact(kpis.ending_cash_usd) : '...'}
              subtitle="GAAP roll-forward"
              subtitleColor="#9AA3B2"
              sparkValues={cashSeries}
              sparkColor="#CBD5E1"
              sparkId="cash"
            />
          </div>

          {/* zone 2: center analytics stack (70% trend chart + 30% segment & variance panel) */}
          <div className="flex h-full min-w-0 flex-col gap-3.5">
            {/* upper panel (~70% height): primary performance trend chart */}
            <div className="liquid-glass-8 flex min-h-[340px] flex-[7] flex-col px-5 pt-4 pb-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium tracking-[0.09em] uppercase text-[#9AA3B2]">
                  Net Revenue &amp; EBITDA Performance ({yearRangeLabel})
                </h3>
                <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-[#9AA3B2]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#5BB5D5]" />
                    Net Revenue
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#E25D52]" />
                    EBITDA
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="h-0 w-3.5 border-t border-dashed"
                      style={{ borderColor: 'rgba(203, 213, 225, 0.45)' }}
                    />
                    Budget
                  </span>
                </div>
              </div>

              {/* borderless frosted 8% glass dynamic callout tags */}
              {(peakRevRow || latestRevRow) && (
                <div className="font-mono-num mb-1.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                  {peakRevRow && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[#F4F6F9]"
                      style={{ backgroundColor: 'rgba(255, 255, 255, 0.08)', border: 'none' }}
                    >
                      Peak Rev:{' '}
                      <span className="text-[#5BB5D5]">
                        {formatUsdCompact(peakRevRow.net_revenue_usd)}
                      </span>{' '}
                      <span className="text-[#9AA3B2]">({formatMonthLabel(peakRevRow.period)})</span>
                    </span>
                  )}
                  {latestRevRow && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[#F4F6F9]"
                      style={{ backgroundColor: 'rgba(255, 255, 255, 0.08)', border: 'none' }}
                    >
                      Latest:{' '}
                      <span className="text-[#F4F6F9]">
                        {formatUsdCompact(latestRevRow.net_revenue_usd)}
                      </span>{' '}
                      <span className="text-[#9AA3B2]">({formatMonthLabel(latestRevRow.period)})</span>
                    </span>
                  )}
                </div>
              )}

              <div className="min-h-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthly} margin={{ top: 10, right: 28, left: 0, bottom: 2 }}>
                    <defs>
                      <linearGradient id="execRevFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgba(91, 181, 213, 0.22)" />
                        <stop offset="100%" stopColor="rgba(91, 181, 213, 0)" />
                      </linearGradient>
                      <linearGradient id="execEbitdaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgba(226, 93, 82, 0.18)" />
                        <stop offset="100%" stopColor="rgba(226, 93, 82, 0)" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.06)" />
                    <XAxis
                      dataKey="period"
                      axisLine={false}
                      tickLine={false}
                      minTickGap={28}
                      tickFormatter={(v: string) => formatAxisMonth(v)}
                      tick={{
                        fill: '#7B8494',
                        fontSize: 11,
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={54}
                      tickFormatter={(v: number) => formatCompactMillions(v)}
                      domain={[0, (dataMax: number) => dataMax * 1.12]}
                      tick={{
                        fill: '#7B8494',
                        fontSize: 11,
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                    />
                    <Tooltip
                      cursor={{
                        stroke: 'rgba(255, 255, 255, 0.25)',
                        strokeWidth: 1,
                        strokeDasharray: '3 4',
                      }}
                      content={<MainTrendTooltip />}
                    />
                    <Area
                      type="monotone"
                      dataKey="net_revenue_usd"
                      stroke="#5BB5D5"
                      strokeWidth={2.2}
                      fill="url(#execRevFill)"
                      isAnimationActive={false}
                      dot={(props) => {
                        if (props.index !== lastIdx) return <g key={`rev-d-${props.index}`} />;
                        return (
                          <g key={`rev-last-${props.index}`}>
                            <circle cx={props.cx} cy={props.cy} r={6} fill="rgba(91, 181, 213, 0.28)" />
                            <circle cx={props.cx} cy={props.cy} r={3} fill="#5BB5D5" />
                          </g>
                        );
                      }}
                      activeDot={{ r: 4.5, fill: '#5BB5D5', stroke: '#F4F6F9', strokeWidth: 1.5 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="ebitda_usd"
                      stroke="#E25D52"
                      strokeWidth={2.0}
                      fill="url(#execEbitdaFill)"
                      isAnimationActive={false}
                      dot={(props) => {
                        if (props.index !== lastIdx) return <g key={`eb-d-${props.index}`} />;
                        return (
                          <g key={`eb-last-${props.index}`}>
                            <circle cx={props.cx} cy={props.cy} r={5.5} fill="rgba(226, 93, 82, 0.28)" />
                            <circle cx={props.cx} cy={props.cy} r={2.8} fill="#E25D52" />
                          </g>
                        );
                      }}
                      activeDot={{ r: 4, fill: '#E25D52', stroke: '#F4F6F9', strokeWidth: 1.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="budget_net_revenue_usd"
                      stroke="rgba(203, 213, 225, 0.35)"
                      strokeWidth={1.2}
                      strokeDasharray="4 4"
                      dot={false}
                      activeDot={{ r: 3, fill: '#CBD5E1', stroke: 'none' }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* lower panel (~30% height): segment share & quarterly budget variance */}
            <div className="liquid-glass-8 flex min-h-[168px] flex-[3] flex-col justify-between px-5 py-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium tracking-[0.09em] uppercase text-[#9AA3B2]">
                  Revenue by Segment &amp; Quarterly Budget Variance
                </h3>
                <div className="font-mono-num flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className="rounded-full px-2.5 py-0.5"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.06)',
                      color: ytdVar >= 0 ? '#46C993' : '#E05A5A',
                      border: 'none',
                    }}
                  >
                    YTD Variance: {formatSignedPct(ytdVar)}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.06)',
                      color: momGrowth >= 0 ? '#46C993' : '#E05A5A',
                      border: 'none',
                    }}
                  >
                    MoM Growth: {formatSignedPct(momGrowth)}
                  </span>
                </div>
              </div>

              <div className="grid flex-1 grid-cols-1 items-center gap-7 sm:grid-cols-[44%_1fr]">
                <SegmentStackedBar rows={execData.segment_share ?? []} />
                <QuarterlyVarianceBars rows={execData.quarterly_variance ?? []} />
              </div>
            </div>
          </div>

          {/* zone 3: open breathing space showcasing full-height frameless landmark */}
          <div aria-hidden="true" className="hidden lg:block" />
        </div>
      </div>

      {/* below-fold full gaap statement table over pure obsidian */}
      <div className="relative z-10 w-full bg-[#050507] px-6 pt-8 pb-16">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h4 className="text-[11px] font-medium tracking-[0.09em] uppercase text-[#9AA3B2]">
              Consolidated GAAP Statement ({execCadence})
            </h4>
            <div className="cockpit-pill inline-flex rounded-full p-0.5">
              {(['monthly', 'quarterly'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeCadence(c)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] capitalize transition-colors ${
                    execCadence === c
                      ? 'bg-white/[0.12] font-medium text-[#F4F6F9]'
                      : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const rows =
                execCadence === 'monthly'
                  ? (execData.monthly_statements ?? [])
                  : (execData.quarterly_statements ?? []);
              downloadCsv(rows, `gaap_statement_${execCadence}.csv`);
            }}
            className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-200"
          >
            <Download className="h-3 w-3" />
            Export CSV
          </button>
        </div>

        <div className="liquid-glass-8 overflow-x-auto px-5 py-3">
          <table className="font-mono-num w-full text-right text-xs">
            <thead>
              <tr className="text-[10.5px] tracking-[0.08em] uppercase text-[#9AA3B2]">
                <th className="py-2.5 pr-4 text-left">Period</th>
                <th className="px-3 py-2.5">Net Rev</th>
                <th className="px-3 py-2.5">Gross Profit</th>
                <th className="px-3 py-2.5">OpEx</th>
                <th className="px-3 py-2.5">EBITDA</th>
                <th className="px-3 py-2.5">Margin</th>
                <th className="px-3 py-2.5">OCF</th>
                <th className="px-3 py-2.5">FCF</th>
                <th className="py-2.5 pl-3">Ending Cash</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {(execCadence === 'monthly'
                ? (execData.monthly_statements ?? [])
                : (execData.quarterly_statements ?? [])
              ).map((row) => (
                <tr
                  key={row.period ?? row.quarter}
                  className="transition-colors hover:bg-white/[0.03]"
                >
                  <td className="py-2 pr-4 text-left text-[#F4F6F9]">
                    {row.period ?? row.quarter}
                  </td>
                  <td className="px-3 py-2">{formatUsdCompact(row.net_revenue_usd)}</td>
                  <td className="px-3 py-2">{formatUsdCompact(row.gross_profit_usd)}</td>
                  <td className="px-3 py-2">{formatUsdCompact(row.total_opex_usd)}</td>
                  <td className="px-3 py-2 text-[#F4F6F9]">
                    {formatUsdCompact(row.ebitda_usd)}
                  </td>
                  <td className="px-3 py-2 text-[#46C993]">
                    {formatPct(row.ebitda_margin_pct)}
                  </td>
                  <td className="px-3 py-2">{formatUsdCompact(row.ocf_usd)}</td>
                  <td className="px-3 py-2 text-[#5BB5D5]">
                    {formatUsdCompact(row.fcf_usd)}
                  </td>
                  <td className="py-2 pl-3 text-[#F4F6F9]">
                    {formatUsdCompact(row.ending_cash_usd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
