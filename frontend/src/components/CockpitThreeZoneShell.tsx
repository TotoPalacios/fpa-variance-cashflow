import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import type { RegionTheme } from '../lib/regions';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonthLabel(period?: string): string {
  if (!period) return '';
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return period;
  return `${MONTH_NAMES[idx]} ${y}`;
}

export function formatAxisMonth(period?: string): string {
  if (!period) return '';
  const [y, m] = period.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return period;
  if (idx === 0 || idx === 11) return `${MONTH_NAMES[idx]} '${y.slice(2)}`;
  return MONTH_NAMES[idx];
}

export function formatCompactMillions(v: number): string {
  if (Math.abs(v) >= 1_000_000) {
    const m = v / 1_000_000;
    return Math.abs(m - Math.round(m)) < 0.05 ? `$${m.toFixed(0)}M` : `$${m.toFixed(1)}M`;
  }
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

export function shortSegmentName(name: string): string {
  if (name === 'Merchant Services') return 'Merchant';
  if (name === 'Consumer Lending') return 'Lending';
  if (name === 'Digital Wallet') return 'Wallet';
  return name;
}

export function SparklineArea({
  values,
  color,
  id,
}: {
  values: number[];
  color: string;
  id: string;
}) {
  const w = 132;
  const h = 44;
  const padX = 5;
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

  const lineD = pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  const last = pts[pts.length - 1];
  const areaD = `${lineD} L ${last.x.toFixed(2)} ${h} L ${pts[0].x.toFixed(2)} ${h} Z`;
  const gradId = `spark-grad-${id}`;
  const glowId = `spark-glow-${id}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[44px] w-full overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
        <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path
        d={lineD}
        fill="none"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${glowId})`}
      />
      <circle cx={last.x} cy={last.y} r={5.5} fill={color} fillOpacity={0.32} />
      <circle cx={last.x} cy={last.y} r={2.5} fill={color} />
    </svg>
  );
}

// sleek horizontal signed or proportion gauge for non-time-series kpi cards
export function MiniImpactBar({
  ratio,
  color,
  signed = false,
  topLabel,
  bottomLabel,
}: {
  ratio: number;
  color: string;
  signed?: boolean;
  topLabel?: string;
  bottomLabel?: string;
}) {
  const clamped = Math.max(-1, Math.min(1, ratio));
  const absPct = Math.round(Math.abs(clamped) * 100);
  const fillPct = Math.max(absPct, absPct > 0 ? 6 : 0);

  return (
    <div className="flex w-full flex-col justify-center gap-1.5 pl-1">
      {topLabel && (
        <div className="font-mono-num flex justify-end text-[9.5px] tracking-[0.06em] uppercase text-[#8B95A5]">
          {topLabel}
        </div>
      )}
      {signed ? (
        <div className="relative h-[8px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          {/* center zero reference hairline */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-white/25"
          />
          {clamped >= 0 ? (
            <div
              className="absolute inset-y-0 left-1/2 rounded-r-full transition-all duration-300"
              style={{
                width: `${fillPct / 2}%`,
                backgroundColor: color,
                boxShadow: `0 0 10px ${color}66`,
              }}
            />
          ) : (
            <div
              className="absolute inset-y-0 right-1/2 rounded-l-full transition-all duration-300"
              style={{
                width: `${fillPct / 2}%`,
                backgroundColor: color,
                boxShadow: `0 0 10px ${color}66`,
              }}
            />
          )}
        </div>
      ) : (
        <div className="relative h-[8px] w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${fillPct}%`,
              backgroundColor: color,
              boxShadow: `0 0 10px ${color}66`,
            }}
          />
        </div>
      )}
      {bottomLabel && (
        <div className="font-mono-num flex justify-end text-[9.5px] text-[#7B8494]">
          {bottomLabel}
        </div>
      )}
    </div>
  );
}

export function CockpitKpiCard({
  label,
  value,
  subtitle,
  subtitleColor = '#9AA3B2',
  visual,
}: {
  label: string;
  value: string;
  subtitle: string;
  subtitleColor?: string;
  visual?: ReactNode;
}) {
  return (
    <div className="cockpit-card flex flex-1 items-center justify-between gap-2 px-4 py-3">
      <div className={visual ? 'min-w-0 flex-[0_0_56%]' : 'min-w-0 flex-1'}>
        <div className="truncate text-[10.5px] font-medium tracking-[0.08em] uppercase text-[#9AA3B2]">
          {label}
        </div>
        <div className="font-mono-num mt-1 truncate text-[24px] leading-tight font-bold tracking-[-0.02em] text-[#F4F6F9] xl:text-[26px]">
          {value}
        </div>
        <div
          className="font-mono-num mt-1 truncate text-[11px]"
          style={{ color: subtitleColor }}
        >
          {subtitle}
        </div>
      </div>
      {visual && (
        <div className="flex min-w-0 flex-[0_0_44%] items-center justify-end">
          {visual}
        </div>
      )}
    </div>
  );
}

interface CalloutLabelProps {
  viewBox?: { x?: number; y?: number };
  title: string;
  subtitle: string;
  align?: 'center' | 'right' | 'left';
}

// anchored glass callout tag rendered directly above peak and latest chart dots
export function ChartCalloutTag({
  viewBox,
  title,
  subtitle,
  align = 'center',
}: CalloutLabelProps) {
  const cx = viewBox?.x ?? 0;
  const cy = viewBox?.y ?? 0;
  const boxW = 132;
  const boxH = 38;
  const offsetX =
    align === 'right'
      ? cx - boxW + 8
      : align === 'left'
        ? cx - 8
        : cx - boxW / 2;
  const boxY = Math.max(cy - boxH - 14, 4);

  return (
    <g pointerEvents="none">
      <line
        x1={cx}
        y1={boxY + boxH}
        x2={cx}
        y2={cy - 5}
        stroke="rgba(255, 255, 255, 0.22)"
        strokeWidth={1}
      />
      <rect
        x={offsetX}
        y={boxY}
        width={boxW}
        height={boxH}
        rx={7}
        fill="rgba(20, 24, 34, 0.92)"
        stroke="rgba(255, 255, 255, 0.16)"
        strokeWidth={1}
      />
      <text
        x={offsetX + boxW / 2}
        y={boxY + 15}
        textAnchor="middle"
        fill="#F4F6F9"
        fontSize="10.5"
        fontWeight={600}
        fontFamily="JetBrains Mono, monospace"
      >
        {title}
      </text>
      <text
        x={offsetX + boxW / 2}
        y={boxY + 29}
        textAnchor="middle"
        fill="#9AA3B2"
        fontSize="9.5"
        fontFamily="JetBrains Mono, monospace"
      >
        {subtitle}
      </text>
    </g>
  );
}

interface RegionHubCardProps {
  theme: RegionTheme;
  activePreset: string;
  localEntitiesCount: number;
}

function RegionHubCard({
  theme,
  activePreset,
  localEntitiesCount,
}: RegionHubCardProps) {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div className="cockpit-card relative hidden h-full overflow-hidden bg-[#06080E] lg:block">
      <AnimatePresence mode="wait" initial={false}>
        {theme.bgImage ? (
          <motion.img
            key={theme.key}
            src={theme.bgImage}
            alt={theme.label}
            decoding="async"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.03 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0.2 } }
                : {
                    opacity: 0,
                    scale: 1.015,
                    transition: { duration: 0.26, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{ duration: reducedMotion ? 0.2 : 0.55, ease: EASE_OUT_EXPO }}
            className={`h-full w-full object-cover select-none ${
              theme.key === 'BR' ? 'object-bottom' : 'object-center'
            }`}
          />
        ) : (
          <motion.div
            key="GLOBAL"
            className="relative h-full w-full"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            transition={{ duration: reducedMotion ? 0.2 : 0.45, ease: EASE_OUT_EXPO }}
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 72% 62% at 50% 52%, rgba(200, 29, 24, 0.22) 0%, rgba(200, 29, 24, 0.05) 50%, rgba(6, 8, 14, 0.92) 85%)',
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* subtle bottom dark vignette so pedestal anchors cleanly into card base */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
        style={{
          background:
            'linear-gradient(180deg, rgba(6, 8, 14, 0) 0%, rgba(6, 8, 14, 0.65) 100%)',
        }}
      />

      {/* top-right region hub badge and live coordinate telemetry */}
      <div className="pointer-events-none absolute top-4 right-4 z-10 flex flex-col items-end text-right">
        <div className="font-mono-num rounded-md border border-white/15 bg-[#090B12]/78 px-3 py-1 text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#F4F6F9] backdrop-blur-md">
          {theme.hubBadge}
        </div>
        <div className="font-mono-num mt-2 space-y-0.5 text-[9.5px] tracking-[0.12em] uppercase text-slate-300/65">
          <div>{theme.hubMetro}</div>
          <div>{activePreset.toUpperCase()} SCENARIO ACTIVE</div>
          <div>LOCAL ENTITIES: {localEntitiesCount}</div>
        </div>
      </div>
    </div>
  );
}

interface CockpitThreeZoneShellProps {
  theme: RegionTheme;
  activePreset: string;
  localEntitiesCount: number;
  leftColumn: ReactNode;
  centerColumn: ReactNode;
  belowFold?: ReactNode;
}

// shared single-viewport 3-zone widescreen cockpit layout for all 5 tabs
export function CockpitThreeZoneShell({
  theme,
  activePreset,
  localEntitiesCount,
  leftColumn,
  centerColumn,
  belowFold,
}: CockpitThreeZoneShellProps) {
  return (
    <div className="relative w-full bg-[#050507]">
      <div className="relative w-full lg:h-[calc(100vh-92px)] lg:min-h-[620px]">
        <div className="grid h-full w-full grid-cols-1 gap-3.5 px-6 pt-4 pb-5 lg:grid-cols-[minmax(268px,23%)_minmax(520px,51%)_minmax(280px,26%)]">
          {/* zone 1: left vertical stack of 5 equal-height kpi cards */}
          <div className="flex h-full flex-col gap-3">{leftColumn}</div>

          {/* zone 2: center 2-tier analytics stack */}
          <div className="flex h-full min-w-0 flex-col gap-3.5">{centerColumn}</div>

          {/* zone 3: dedicated full-height portrait region hub card */}
          <RegionHubCard
            theme={theme}
            activePreset={activePreset}
            localEntitiesCount={localEntitiesCount}
          />
        </div>
      </div>

      {belowFold && (
        <div className="relative z-10 w-full bg-[#050507] px-6 pt-6 pb-16">
          {belowFold}
        </div>
      )}
    </div>
  );
}
