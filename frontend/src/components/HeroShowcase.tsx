import { ArrowDownRight, ArrowRight, ChevronDown } from 'lucide-react';
import { formatPct, formatSci, formatSignedPct, formatUsdCompact } from '../lib/format';
import { regionShortLabel, type RegionTheme } from '../lib/regions';
import type { ForecastResponse, RegionOption } from '../lib/types';
import { HeroWorldGlobe } from './HeroWorldGlobe';
import { LiquidKpiCard } from './LiquidKpiCard';

interface HeroShowcaseProps {
  theme: RegionTheme;
  regions: RegionOption[];
  selectedCurrencies: string[];
  onSelectAllRegions: () => void;
  onSelectSingleCurrency: (currency: string) => void;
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
    return <div className="h-36 w-full max-w-[440px]" />;
  }

  const values = rows.map((r) => r.ending_cash_usd);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 1);

  const w = 440;
  const h = 152;
  const padX = 10;
  const padTop = 20;
  const padBottom = 28;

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
    <div className="relative w-full max-w-[440px]">
      <div className="font-mono-num mb-1.5 flex items-center justify-between text-[11px] text-zinc-500">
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
          r={9}
          fill={`rgba(${glowRgb}, 0.28)`}
          className="accent-transition"
        />
        <circle
          cx={last.x}
          cy={last.y}
          r={3.5}
          fill={accent}
          filter="url(#heroDotGlow)"
          className="accent-transition"
        />

        {/* quiet axis endpoints */}
        <text
          x={pts[0].x}
          y={h - 8}
          fill="rgba(161,161,170,0.65)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {pts[0].period}
        </text>
        <text
          x={last.x}
          y={h - 8}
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
  regions,
  selectedCurrencies,
  onSelectAllRegions,
  onSelectSingleCurrency,
  baseForecast,
  gaapPassed,
  gaapResidual,
  onJumpToTab,
}: HeroShowcaseProps) {
  const kpis = baseForecast?.kpis;
  const horizon = kpis?.horizon_months ?? 18;
  const isAllRegions = regions.length > 0 && selectedCurrencies.length === regions.length;

  const scrollToCockpit = () => {
    document.getElementById('cockpit')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section className="relative z-10 flex min-h-screen flex-col justify-between overflow-hidden bg-[#050507] pl-5 pr-5 pt-5 pb-10 sm:pl-8 sm:pr-8 lg:pl-10 lg:pr-12 xl:pl-12 xl:pr-14">
      {/* subtle ambient radial glow in right hero space melting seamlessly into obsidian */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `radial-gradient(ellipse 52% 64% at 74% 52%, rgba(${theme.glowRgb}, 0.16) 0%, rgba(${theme.glowRgb}, 0.05) 48%, rgba(5, 5, 7, 0) 80%)`,
          transition: 'background 550ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* layer 1 (bottom): enlarged 3d world globe anchored right with subtle horizon crop behind seam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
      >
        <div className="absolute right-[-70px] bottom-[-85px] sm:right-[-40px] sm:bottom-[-95px] lg:right-[-30px] lg:bottom-[-105px] xl:right-[10px] xl:bottom-[-115px]">
          <HeroWorldGlobe theme={theme} />
        </div>
      </div>

      {/* subtle left-column readability scrim so enlarged globe never competes with copy */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          background:
            'linear-gradient(90deg, rgba(5, 5, 7, 0.82) 0%, rgba(5, 5, 7, 0.56) 34%, rgba(5, 5, 7, 0.14) 56%, rgba(5, 5, 7, 0) 76%)',
        }}
      />

      {/* soft bottom obsidian horizon dissolve so the enlarged globe melts cleanly at the fold */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 left-0 z-[3] h-44"
        style={{
          background:
            'linear-gradient(180deg, rgba(5, 5, 7, 0) 0%, rgba(5, 5, 7, 0.52) 55%, rgba(5, 5, 7, 0.96) 100%)',
        }}
      />

      {/* layer 3 (top): ultra-minimal transparent top bar aligned cleanly to the left */}
      <header className="relative z-10 flex w-full max-w-[1440px] items-center justify-between gap-4">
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

      {/* hero left editorial column above globe and mosaic seam */}
      <div className="relative z-10 my-auto w-full max-w-[1440px] py-8 lg:py-10">
        <div className="w-full max-w-[540px] lg:max-w-[46%]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="font-mono-num flex items-center gap-2 text-[11px] tracking-[0.2em] uppercase text-zinc-400">
              <span
                className="accent-transition h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: theme.accent }}
              />
              <span>{theme.eyebrow}</span>
            </div>

            {/* quiet region switcher pills directly in hero to preview live currency backdrops */}
            {regions.length > 0 && (
              <div className="cockpit-pill inline-flex items-center gap-0.5 rounded-full p-0.5">
                <button
                  type="button"
                  onClick={onSelectAllRegions}
                  className={`font-mono-num cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] transition-colors ${
                    isAllRegions
                      ? 'bg-white/14 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  All
                </button>
                {regions.map((opt) => {
                  const isSingle =
                    selectedCurrencies.length === 1 && selectedCurrencies[0] === opt.currency;
                  return (
                    <button
                      key={opt.currency}
                      type="button"
                      onClick={() => onSelectSingleCurrency(opt.currency)}
                      className={`font-mono-num cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] transition-colors ${
                        isSingle ? 'font-medium' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                      style={
                        isSingle
                          ? { backgroundColor: theme.accent, color: theme.accentText }
                          : undefined
                      }
                    >
                      {regionShortLabel(opt)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <h1 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-zinc-50 sm:text-5xl lg:text-6xl">
            Variance &amp; Cash Flow
          </h1>

          <p className="mt-3.5 max-w-md text-sm leading-relaxed text-zinc-400 sm:text-base">
            Exact PVM + FX decomposition, US GAAP statements, and 5,000-path Cholesky Monte Carlo.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-5">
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

          {/* compact live cash trajectory tucked inside the left column */}
          <div className="mt-8">
            <FramelessTrendPreview
              forecast={baseForecast}
              accent={theme.accent}
              glowRgb={theme.glowRgb}
            />
          </div>
        </div>
      </div>

      {/* bottom row: 4 borderless liquid-glass kpi metrics aligned left */}
      <div className="relative z-10 grid w-full max-w-[1260px] grid-cols-1 gap-4 pb-6 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* luminous horizon chapter divider transitioning cleanly into #cockpit */}
      <div className="pointer-events-none absolute right-0 bottom-0 left-0 z-20 flex flex-col items-center">
        {/* soft center atmospheric bloom rising gently from the horizon seam */}
        <div
          aria-hidden="true"
          className="h-12 w-full max-w-3xl"
          style={{
            background: `radial-gradient(ellipse 65% 100% at 50% 100%, rgba(${theme.glowRgb}, 0.16) 0%, rgba(${theme.glowRgb}, 0.04) 48%, rgba(5, 5, 7, 0) 80%)`,
            transition: 'background 550ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

        {/* interactive chapter cue sitting cleanly on the horizon */}
        <button
          type="button"
          onClick={scrollToCockpit}
          className="font-mono-num pointer-events-auto mb-2 inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1 text-[10px] tracking-[0.18em] uppercase text-zinc-400 transition-colors hover:text-zinc-100"
          style={{ backgroundColor: 'rgba(5, 5, 7, 0.72)' }}
        >
          <span
            className="accent-transition h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: theme.accent }}
          />
          <span>02 / Financial Cockpit</span>
          <ChevronDown className="h-3 w-3 animate-bounce text-zinc-400" />
        </button>

        {/* hairline luminous horizon beam with subtle traveling accent light sweep */}
        <div className="relative h-px w-full overflow-hidden bg-gradient-to-r from-transparent via-white/[0.14] to-transparent">
          <div
            className="horizon-sweep h-full w-64"
            style={{
              background: `linear-gradient(90deg, transparent 0%, rgba(${theme.glowRgb}, 0.85) 50%, transparent 100%)`,
            }}
          />
        </div>
      </div>
    </section>
  );
}
