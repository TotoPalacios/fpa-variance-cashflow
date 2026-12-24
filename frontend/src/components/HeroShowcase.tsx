import { ArrowDownRight, ArrowRight } from 'lucide-react';
import { formatPct, formatSci, formatSignedPct, formatUsdCompact } from '../lib/format';
import type { RegionTheme } from '../lib/regions';
import type { ForecastResponse } from '../lib/types';
import { LiquidKpiCard } from './LiquidKpiCard';

interface HeroShowcaseProps {
  theme: RegionTheme;
  baseForecast: ForecastResponse | null;
  gaapPassed: boolean;
  gaapResidual: number;
  onJumpToTab: (tab: 'executive' | 'variance' | 'forecast' | 'monte-carlo') => void;
}

function FramelessTrendPreview({
  forecast,
  accent,
  glowRgb,
}: {
  forecast: ForecastResponse | null;
  accent: string;
  glowRgb: string;
}) {
  const rows = forecast?.monthly_statement ?? [];
  if (rows.length < 2) {
    return <div className="h-56 w-full" />;
  }

  const values = rows.map((r) => r.ending_cash_usd);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 1);

  const w = 460;
  const h = 210;
  const padX = 16;
  const padTop = 26;
  const padBottom = 34;

  const pts = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * (w - padX * 2);
    const y = padTop + (1 - (v - minVal) / span) * (h - padTop - padBottom);
    return { x, y, v, period: rows[idx].period ?? '' };
  });

  // smooth quadratic path through forecast cash trajectory
  let lineD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    const midY = ((prev.y + curr.y) / 2).toFixed(1);
    lineD += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)}, ${midX} ${midY}`;
  }
  const last = pts[pts.length - 1];
  lineD += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  const areaD = `${lineD} L ${last.x.toFixed(1)} ${h - padBottom} L ${pts[0].x.toFixed(1)} ${h - padBottom} Z`;

  return (
    <div className="relative w-full max-w-[480px] lg:ml-auto">
      <div className="font-mono-num mb-2 flex items-center justify-between text-[11px] text-zinc-500">
        <span>BASE CASH TRAJECTORY ({rows.length}M)</span>
        <span className="text-zinc-300">
          {formatUsdCompact(values[0])} -&gt; {formatUsdCompact(values[values.length - 1])}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full overflow-visible">
        <defs>
          <linearGradient id="heroCurveReflect" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={`rgba(${glowRgb}, 0.32)`} />
            <stop offset="65%" stopColor={`rgba(${glowRgb}, 0.06)`} />
            <stop offset="100%" stopColor="rgba(5, 5, 7, 0)" />
          </linearGradient>
          <filter id="heroDotGlow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* subtle horizontal guide */}
        <line
          x1={padX}
          y1={h - padBottom}
          x2={w - padX}
          y2={h - padBottom}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={1}
        />

        {/* dark accent reflection beneath curve */}
        <path d={areaD} fill="url(#heroCurveReflect)" />

        {/* crisp white curve */}
        <path
          d={lineD}
          fill="none"
          stroke="rgba(255,255,255,0.92)"
          strokeWidth={2}
          strokeLinecap="round"
        />

        {/* soft glowing accent endpoint */}
        <circle
          cx={last.x}
          cy={last.y}
          r={10}
          fill={`rgba(${glowRgb}, 0.28)`}
          className="accent-transition"
        />
        <circle
          cx={last.x}
          cy={last.y}
          r={4}
          fill={accent}
          filter="url(#heroDotGlow)"
          className="accent-transition"
        />

        {/* quiet axis endpoints */}
        <text
          x={pts[0].x}
          y={h - 12}
          fill="rgba(161,161,170,0.65)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {pts[0].period}
        </text>
        <text
          x={last.x}
          y={h - 12}
          textAnchor="end"
          fill="rgba(228,228,231,0.85)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {last.period}
        </text>
      </svg>
    </div>
  );
}

export function HeroShowcase({
  theme,
  baseForecast,
  gaapPassed,
  gaapResidual,
  onJumpToTab,
}: HeroShowcaseProps) {
  const kpis = baseForecast?.kpis;
  const horizon = kpis?.horizon_months ?? 18;

  const scrollToCockpit = () => {
    document.getElementById('cockpit')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section className="relative z-10 flex min-h-screen flex-col justify-between px-6 pt-5 pb-10 sm:px-10 lg:px-16">
      {/* ultra-minimal transparent top bar */}
      <header className="mx-auto flex w-full max-w-[1380px] items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <a
            href="#top"
            className="text-sm font-semibold tracking-tight text-zinc-100 transition-opacity hover:opacity-80"
          >
            fpa engine
          </a>
          <nav className="hidden items-center gap-6 text-xs text-zinc-400 md:flex">
            <button
              type="button"
              onClick={() => onJumpToTab('executive')}
              className="cursor-pointer transition-colors hover:text-zinc-100"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('variance')}
              className="cursor-pointer transition-colors hover:text-zinc-100"
            >
              Variance
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('forecast')}
              className="cursor-pointer transition-colors hover:text-zinc-100"
            >
              Forecast
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('monte-carlo')}
              className="cursor-pointer transition-colors hover:text-zinc-100"
            >
              Monte Carlo
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <div className="font-mono-num hidden items-center gap-2 text-[11px] text-zinc-300 sm:flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                gaapPassed ? 'bg-emerald-400' : 'bg-rose-500'
              }`}
            />
            <span>
              {gaapPassed ? 'GAAP Verified' : 'GAAP Alert'} {formatSci(gaapResidual)}
            </span>
          </div>
          <button
            type="button"
            onClick={scrollToCockpit}
            className="cursor-pointer rounded-full bg-zinc-100 px-4 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-white"
          >
            Enter Cockpit
          </button>
        </div>
      </header>

      {/* main hero split: editorial left + frameless live trend preview right */}
      <div className="mx-auto my-auto grid w-full max-w-[1380px] grid-cols-1 items-center gap-12 py-14 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="font-mono-num flex items-center gap-2.5 text-[11px] tracking-[0.2em] uppercase text-zinc-400">
            <span
              className="accent-transition h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: theme.accent }}
            />
            <span>{theme.eyebrow}</span>
          </div>

          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-zinc-50 sm:text-5xl lg:text-6xl">
            Variance &amp; Cash Flow
          </h1>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            Exact PVM + FX decomposition, US GAAP statements, and 5,000-path Cholesky Monte Carlo.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={scrollToCockpit}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-zinc-100 px-6 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-white"
            >
              <span>Enter Cockpit</span>
              <ArrowDownRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('variance')}
              className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-100"
            >
              <span>Explore Model</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <FramelessTrendPreview
            forecast={baseForecast}
            accent={theme.accent}
            glowRgb={theme.glowRgb}
          />
        </div>
      </div>

      {/* bottom row: 4 borderless liquid-glass kpi metrics from live base forecast */}
      <div className="mx-auto grid w-full max-w-[1380px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <LiquidKpiCard
          label={`${horizon}M Forecast Revenue`}
          value={kpis ? formatUsdCompact(kpis.cumulative_revenue_usd) : '...'}
          delta={kpis ? formatSignedPct(kpis.revenue_vs_trailing_pct) : undefined}
          deltaTone={kpis && kpis.revenue_vs_trailing_pct >= 0 ? 'positive' : 'negative'}
          sublabel="vs trailing"
        />
        <LiquidKpiCard
          label={`${horizon}M Forecast EBITDA`}
          value={kpis ? formatUsdCompact(kpis.cumulative_ebitda_usd) : '...'}
          delta={kpis ? `${formatPct(kpis.ebitda_margin_pct)} margin` : undefined}
          deltaTone="positive"
          sublabel={kpis ? formatSignedPct(kpis.ebitda_vs_trailing_pct) : undefined}
        />
        <LiquidKpiCard
          label={`${horizon}M Forecast FCF`}
          value={kpis ? formatUsdCompact(kpis.cumulative_fcf_usd) : '...'}
          delta={kpis ? formatSignedPct(kpis.fcf_vs_trailing_pct) : undefined}
          deltaTone={kpis && kpis.fcf_vs_trailing_pct >= 0 ? 'positive' : 'negative'}
          sublabel="vs trailing"
        />
        <LiquidKpiCard
          label="Projected Ending Cash"
          value={kpis ? formatUsdCompact(kpis.ending_cash_usd) : '...'}
          delta={kpis ? formatSignedPct(kpis.cash_change_pct) : undefined}
          deltaTone={kpis && kpis.cash_change_pct >= 0 ? 'positive' : 'negative'}
          sublabel="vs opening"
        />
      </div>
    </section>
  );
}
