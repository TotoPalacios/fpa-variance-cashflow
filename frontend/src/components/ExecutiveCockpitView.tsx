import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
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
import type { RegionTheme } from '../lib/regions';
import type {
  ExecutiveResponse,
  QuarterlyVarianceRow,
  SegmentShareRow,
  StatementRow,
} from '../lib/types';
import {
  ChartCalloutTag,
  CockpitKpiCard,
  CockpitThreeZoneShell,
  formatAxisMonth,
  formatCompactMillions,
  formatMonthLabel,
  shortSegmentName,
  SparklineArea,
} from './CockpitThreeZoneShell';

interface ExecutiveCockpitViewProps {
  theme: RegionTheme;
  execData: ExecutiveResponse;
  activePreset: string;
  execCadence: 'monthly' | 'quarterly';
  onChangeCadence: (cadence: 'monthly' | 'quarterly') => void;
}

const SEGMENT_COLORS = ['#6FC4DE', '#518FA8', '#8E9AA6', '#5BB5D5'];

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
      className="font-mono-num rounded-xl border border-white/15 px-3.5 py-2.5 text-xs backdrop-blur-md"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.92)' }}
    >
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-200">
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
            className="truncate text-[10.5px] font-medium text-[#CBD5E1]"
            title={row.segment}
          >
            {shortSegmentName(row.segment)}
          </div>
        ))}
      </div>

      {/* thick rounded 100% stacked segment bar */}
      <div className="flex h-[28px] w-full gap-[2px] overflow-hidden rounded-[7px]">
        {rows.map((row, idx) => {
          const pct = Math.max(row.share_pct * 100, 0);
          const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
          return (
            <div
              key={row.segment}
              title={`${row.segment}: ${formatUsdExact(row.revenue_usd)} (${pct.toFixed(1)}%)`}
              style={{
                width: `${pct}%`,
                backgroundColor: color,
              }}
              className="font-mono-num flex h-full items-center justify-start pl-2.5 text-[11px] font-bold text-[#071018] transition-all duration-300"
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
  const barAreaHalfPx = 22;

  return (
    <div className="flex h-full flex-col justify-end">
      <div className="relative grid flex-1 grid-cols-4 items-center gap-3 pt-2 pb-0">
        {/* subtle horizontal zero baseline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-0 top-[44px] h-[1px]"
          style={{ backgroundColor: 'rgba(255, 255, 255, 0.16)' }}
        />

        {rows.map((row) => {
          const isPos = row.variance_pct >= 0;
          const barH = Math.max(Math.round((Math.abs(row.variance_pct) / maxAbs) * barAreaHalfPx), 4);
          const color = isPos ? '#6FC4DE' : '#E05A5A';

          return (
            <div key={row.quarter} className="relative flex h-full flex-col items-center justify-start">
              <div className="relative h-[88px] w-full">
                {isPos ? (
                  <div
                    className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center"
                    style={{ bottom: '44px' }}
                  >
                    <span
                      className="font-mono-num mb-1 text-[10.5px] font-semibold leading-none"
                      style={{ color }}
                    >
                      {formatSignedPct(row.variance_pct, 1)}
                    </span>
                    <div
                      className="w-8 rounded-t-[4px] transition-all duration-300 sm:w-9"
                      style={{ height: `${barH}px`, backgroundColor: color }}
                    />
                  </div>
                ) : (
                  <div
                    className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center"
                    style={{ top: '44px' }}
                  >
                    <div
                      className="w-8 rounded-b-[4px] transition-all duration-300 sm:w-9"
                      style={{ height: `${barH}px`, backgroundColor: color }}
                    />
                    <span
                      className="font-mono-num mt-1 text-[10.5px] font-semibold leading-none"
                      style={{ color }}
                    >
                      {formatSignedPct(row.variance_pct, 1)}
                    </span>
                  </div>
                )}
              </div>
              <div className="font-mono-num mt-1 text-[10px] leading-none text-[#8B95A5]">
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
  const monthly = useMemo(() => execData.monthly_statements ?? [], [execData.monthly_statements]);
  const kpis = execData.kpis;

  const yearRangeLabel = useMemo(() => {
    if (!monthly.length) return '';
    const first = (monthly[0].period ?? '').slice(0, 4);
    const last = (monthly[monthly.length - 1].period ?? '').slice(0, 4);
    return first === last ? first : `${first} - ${last}`;
  }, [monthly]);

  const latestRevRow = monthly.length ? monthly[monthly.length - 1] : null;

  // pick distinct peak callout point (prior-year peak when latest month is also overall peak)
  const midCalloutRow = useMemo(() => {
    if (monthly.length < 4) return null;
    const overallPeak = monthly.reduce((best, cur) =>
      cur.net_revenue_usd > best.net_revenue_usd ? cur : best,
    );
    if (latestRevRow && overallPeak.period !== latestRevRow.period) {
      return { row: overallPeak, prefix: 'Peak Rev' };
    }
    const priorSlice = monthly.slice(0, Math.min(12, Math.max(monthly.length - 4, 1)));
    const priorPeak = priorSlice.reduce((best, cur) =>
      cur.net_revenue_usd > best.net_revenue_usd ? cur : best,
    );
    return { row: priorPeak, prefix: 'Peak Rev' };
  }, [monthly, latestRevRow]);

  const lastIdx = Math.max(monthly.length - 1, 0);

  const revSeries = monthly.map((r) => r.net_revenue_usd);
  const ebitdaSeries = monthly.map((r) => r.ebitda_usd);
  const gpSeries = monthly.map((r) => r.gross_profit_usd);
  const fcfSeries = monthly.map((r) => r.fcf_usd);
  const cashSeries = monthly.map((r) => r.ending_cash_usd);

  const ytdVar = kpis?.revenue_variance_pct ?? 0;
  const momGrowth = kpis?.mom_growth_pct ?? 0;

  return (
    <CockpitThreeZoneShell
      theme={theme}
      activePreset={activePreset}
      localEntitiesCount={execData.local_entities_count ?? 0}
      leftColumn={
        <>
          <CockpitKpiCard
            label="Net Revenue (USD)"
            value={kpis ? formatUsdCompact(kpis.net_revenue_usd) : '...'}
            subtitle={kpis ? `${formatSignedPct(kpis.revenue_variance_pct)} vs Budget` : ''}
            subtitleColor={ytdVar >= 0 ? '#46C993' : '#E05A5A'}
            visual={
              <SparklineArea
                values={revSeries}
                color={ytdVar >= 0 ? '#46C993' : '#E06363'}
                id="rev"
              />
            }
          />
          <CockpitKpiCard
            label="EBITDA"
            value={kpis ? formatUsdCompact(kpis.ebitda_usd) : '...'}
            subtitle={kpis ? `${formatPct(kpis.ebitda_margin_pct)} Margin` : ''}
            subtitleColor="#46C993"
            visual={<SparklineArea values={ebitdaSeries} color="#46C993" id="ebitda" />}
          />
          <CockpitKpiCard
            label="Gross Profit"
            value={kpis ? formatUsdCompact(kpis.gross_profit_usd) : '...'}
            subtitle={kpis ? `${formatPct(kpis.gross_margin_pct)} GM` : ''}
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={gpSeries} color="#6DA7C2" id="gp" />}
          />
          <CockpitKpiCard
            label="Free Cash Flow"
            value={kpis ? formatUsdCompact(kpis.fcf_usd) : '...'}
            subtitle={kpis ? `${formatPct(kpis.cash_conversion_ratio, 0)} FCF/EBITDA` : ''}
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={fcfSeries} color="#8A99A8" id="fcf" />}
          />
          <CockpitKpiCard
            label="Ending Cash"
            value={kpis ? formatUsdCompact(kpis.ending_cash_usd) : '...'}
            subtitle="GAAP roll-forward"
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={cashSeries} color="#CBD5E1" id="cash" />}
          />
        </>
      }
      centerColumn={
        <>
          {/* upper panel (~70% height): glowing performance trend chart with anchored callouts */}
          <div className="cockpit-card flex min-h-[340px] flex-[7] flex-col px-5 pt-4 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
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
                    style={{ borderColor: 'rgba(203, 213, 225, 0.5)' }}
                  />
                  Budget
                </span>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthly} margin={{ top: 44, right: 28, left: 0, bottom: 2 }}>
                  <defs>
                    <linearGradient id="execRevFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(91, 181, 213, 0.30)" />
                      <stop offset="75%" stopColor="rgba(91, 181, 213, 0.05)" />
                      <stop offset="100%" stopColor="rgba(91, 181, 213, 0)" />
                    </linearGradient>
                    <linearGradient id="execEbitdaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(226, 93, 82, 0.26)" />
                      <stop offset="75%" stopColor="rgba(226, 93, 82, 0.04)" />
                      <stop offset="100%" stopColor="rgba(226, 93, 82, 0)" />
                    </linearGradient>
                    <filter id="execLineGlow" x="-10%" y="-25%" width="120%" height="150%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.06)" />
                  <XAxis
                    dataKey="period"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={28}
                    tickFormatter={(v: string) => formatAxisMonth(v)}
                    tick={{
                      fill: '#8B95A5',
                      fontSize: 11,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    tickFormatter={(v: number) => formatCompactMillions(v)}
                    domain={[0, (dataMax: number) => dataMax * 1.18]}
                    tick={{
                      fill: '#8B95A5',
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
                    strokeWidth={2.4}
                    fill="url(#execRevFill)"
                    filter="url(#execLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`rev-d-${props.index}`} />;
                      return (
                        <g key={`rev-last-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={7} fill="rgba(91, 181, 213, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={3.5} fill="#5BB5D5" />
                        </g>
                      );
                    }}
                    activeDot={{ r: 5, fill: '#5BB5D5', stroke: '#F4F6F9', strokeWidth: 1.5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="ebitda_usd"
                    stroke="#E25D52"
                    strokeWidth={2.2}
                    fill="url(#execEbitdaFill)"
                    filter="url(#execLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`eb-d-${props.index}`} />;
                      return (
                        <g key={`eb-last-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={6} fill="rgba(226, 93, 82, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={3} fill="#E25D52" />
                        </g>
                      );
                    }}
                    activeDot={{ r: 4.5, fill: '#E25D52', stroke: '#F4F6F9', strokeWidth: 1.5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="budget_net_revenue_usd"
                    stroke="rgba(203, 213, 225, 0.38)"
                    strokeWidth={1.25}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 3, fill: '#CBD5E1', stroke: 'none' }}
                    isAnimationActive={false}
                  />
                  {midCalloutRow && (
                    <ReferenceDot
                      x={midCalloutRow.row.period}
                      y={midCalloutRow.row.net_revenue_usd}
                      r={4}
                      fill="#5BB5D5"
                      stroke="#F4F6F9"
                      strokeWidth={1.2}
                      label={
                        <ChartCalloutTag
                          title={`${midCalloutRow.prefix}: ${formatUsdCompact(midCalloutRow.row.net_revenue_usd)}`}
                          subtitle={`(${formatMonthLabel(midCalloutRow.row.period)})`}
                          align="center"
                        />
                      }
                    />
                  )}
                  {latestRevRow && (
                    <ReferenceDot
                      x={latestRevRow.period}
                      y={latestRevRow.net_revenue_usd}
                      r={0}
                      fill="transparent"
                      stroke="none"
                      label={
                        <ChartCalloutTag
                          title={`Latest: ${formatUsdCompact(latestRevRow.net_revenue_usd)}`}
                          subtitle={`(${formatMonthLabel(latestRevRow.period)})`}
                          align="right"
                        />
                      }
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* lower panel (~30% height): segment share & quarterly budget variance */}
          <div className="cockpit-card flex min-h-[172px] flex-[3] flex-col justify-between px-5 py-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Revenue by Segment &amp; Quarterly Budget Variance
              </h3>
              <div className="font-mono-num flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`rounded-md border px-2.5 py-0.5 font-medium ${
                    ytdVar >= 0
                      ? 'border-emerald-400/25 bg-emerald-500/15 text-[#46C993]'
                      : 'border-rose-400/25 bg-rose-500/15 text-[#F87171]'
                  }`}
                >
                  YTD Variance: {formatSignedPct(ytdVar)}
                </span>
                <span
                  className={`rounded-md border px-2.5 py-0.5 font-medium ${
                    momGrowth >= 0
                      ? 'border-emerald-400/25 bg-emerald-500/15 text-[#46C993]'
                      : 'border-rose-400/25 bg-rose-500/15 text-[#F87171]'
                  }`}
                >
                  MoM Growth: {formatSignedPct(momGrowth)}
                </span>
              </div>
            </div>

            <div className="grid flex-1 grid-cols-1 items-center gap-5 sm:grid-cols-[46%_1fr]">
              <SegmentStackedBar rows={execData.segment_share ?? []} />
              <div className="h-full sm:border-l sm:border-white/[0.08] sm:pl-5">
                <QuarterlyVarianceBars rows={execData.quarterly_variance ?? []} />
              </div>
            </div>
          </div>
        </>
      }
      belowFold={
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h4 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#9AA3B2]">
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

          <div className="cockpit-card overflow-x-auto px-5 py-3">
            <table className="font-mono-num w-full text-right text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10.5px] tracking-[0.08em] uppercase text-[#9AA3B2]">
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
              <tbody className="divide-y divide-white/[0.04] text-zinc-300">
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
        </>
      }
    />
  );
}
