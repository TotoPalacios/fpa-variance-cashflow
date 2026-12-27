import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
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
import type { ForecastAssumptions, ForecastResponse, StatementRow } from '../lib/types';
import {
  ChartCalloutTag,
  CockpitKpiCard,
  CockpitThreeZoneShell,
  formatAxisMonth,
  formatCompactMillions,
  formatMonthLabel,
  SparklineArea,
} from './CockpitThreeZoneShell';

interface ForecastCockpitViewProps {
  theme: RegionTheme;
  forecastData: ForecastResponse;
  assumptions: ForecastAssumptions;
  activePreset: string;
  localEntitiesCount: number;
}

function ForecastTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { payload?: StatementRow }[];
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
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-[#9AA3B2]">
            <span className="h-2 w-2 rounded-full bg-[#46C993]" />
            Free Cash Flow
          </span>
          <span className="text-[#F4F6F9]">{formatUsdExact(row.fcf_usd)}</span>
        </div>
      </div>
    </div>
  );
}

interface ScenarioChartRow {
  metric: string;
  Downside: number;
  Base: number;
  Upside: number;
}

function ScenarioTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="font-mono-num rounded-xl border border-white/15 px-3.5 py-2.5 text-xs backdrop-blur-md"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.92)' }}
    >
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-200">{label}</div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-[#9AA3B2]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="text-[#F4F6F9]">{formatUsdExact(entry.value ?? 0)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ForecastCockpitView({
  theme,
  forecastData,
  assumptions,
  activePreset,
  localEntitiesCount,
}: ForecastCockpitViewProps) {
  const monthly = useMemo(
    () => forecastData.monthly_statement ?? [],
    [forecastData.monthly_statement],
  );
  const kpis = forecastData.kpis;
  const horizon = kpis?.horizon_months ?? assumptions.horizon_months;

  const revSeries = monthly.map((r) => r.net_revenue_usd);
  const ebitdaSeries = monthly.map((r) => r.ebitda_usd);
  const fcfSeries = monthly.map((r) => r.fcf_usd);
  const cashSeries = monthly.map((r) => r.ending_cash_usd);
  const marginSeries = monthly.map((r) => r.ebitda_margin_pct);

  const lastIdx = Math.max(monthly.length - 1, 0);
  const latestRow = monthly.length ? monthly[monthly.length - 1] : null;
  const peakRow = useMemo(() => {
    if (monthly.length < 3) return null;
    const peak = monthly.reduce((best, cur) =>
      cur.net_revenue_usd > best.net_revenue_usd ? cur : best,
    );
    if (latestRow && peak.period === latestRow.period) {
      return monthly[Math.floor(monthly.length / 2)];
    }
    return peak;
  }, [monthly, latestRow]);

  const scenarioData = useMemo<ScenarioChartRow[]>(() => {
    const byName = new Map(
      (forecastData.scenario_comparison ?? []).map((row) => [row.scenario, row]),
    );
    const d = byName.get('Downside');
    const b = byName.get('Base');
    const u = byName.get('Upside');
    if (!d && !b && !u) return [];
    return [
      {
        metric: 'Cum. Rev',
        Downside: d?.cumulative_revenue_usd ?? 0,
        Base: b?.cumulative_revenue_usd ?? 0,
        Upside: u?.cumulative_revenue_usd ?? 0,
      },
      {
        metric: 'Cum. EBITDA',
        Downside: d?.cumulative_ebitda_usd ?? 0,
        Base: b?.cumulative_ebitda_usd ?? 0,
        Upside: u?.cumulative_ebitda_usd ?? 0,
      },
      {
        metric: 'Cum. FCF',
        Downside: d?.cumulative_fcf_usd ?? 0,
        Base: b?.cumulative_fcf_usd ?? 0,
        Upside: u?.cumulative_fcf_usd ?? 0,
      },
      {
        metric: 'Ending Cash',
        Downside: d?.ending_cash_usd ?? 0,
        Base: b?.ending_cash_usd ?? 0,
        Upside: u?.ending_cash_usd ?? 0,
      },
    ];
  }, [forecastData.scenario_comparison]);

  const fxSign = assumptions.fx_shock_pct >= 0 ? '+' : '';
  const profileSubtitle = `Vol ${(assumptions.volume_growth_annual * 100).toFixed(0)}% / FX ${fxSign}${(assumptions.fx_shock_pct * 100).toFixed(0)}%`;

  return (
    <CockpitThreeZoneShell
      theme={theme}
      activePreset={activePreset}
      localEntitiesCount={localEntitiesCount}
      leftColumn={
        <>
          <CockpitKpiCard
            label={`${horizon}M Forecast Rev`}
            value={kpis ? formatUsdCompact(kpis.cumulative_revenue_usd) : '...'}
            subtitle={
              kpis ? `${formatSignedPct(kpis.revenue_vs_trailing_pct)} vs trailing` : ''
            }
            subtitleColor={(kpis?.revenue_vs_trailing_pct ?? 0) >= 0 ? '#46C993' : '#E05A5A'}
            visual={<SparklineArea values={revSeries} color="#5BB5D5" id="fc-rev" />}
          />
          <CockpitKpiCard
            label={`${horizon}M Forecast EBITDA`}
            value={kpis ? formatUsdCompact(kpis.cumulative_ebitda_usd) : '...'}
            subtitle={kpis ? `${formatPct(kpis.ebitda_margin_pct)} margin` : ''}
            subtitleColor="#46C993"
            visual={<SparklineArea values={ebitdaSeries} color="#E25D52" id="fc-ebitda" />}
          />
          <CockpitKpiCard
            label={`${horizon}M Forecast FCF`}
            value={kpis ? formatUsdCompact(kpis.cumulative_fcf_usd) : '...'}
            subtitle={kpis ? `${formatSignedPct(kpis.fcf_vs_trailing_pct)} vs trailing` : ''}
            subtitleColor={(kpis?.fcf_vs_trailing_pct ?? 0) >= 0 ? '#46C993' : '#E05A5A'}
            visual={<SparklineArea values={fcfSeries} color="#46C993" id="fc-fcf" />}
          />
          <CockpitKpiCard
            label="Projected Ending Cash"
            value={kpis ? formatUsdCompact(kpis.ending_cash_usd) : '...'}
            subtitle={kpis ? `${formatSignedPct(kpis.cash_change_pct)} vs opening` : ''}
            subtitleColor={(kpis?.cash_change_pct ?? 0) >= 0 ? '#46C993' : '#E05A5A'}
            visual={<SparklineArea values={cashSeries} color="#CBD5E1" id="fc-cash" />}
          />
          <CockpitKpiCard
            label="Driver Profile"
            value={activePreset}
            subtitle={profileSubtitle}
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={marginSeries} color="#6DA7C2" id="fc-margin" />}
          />
        </>
      }
      centerColumn={
        <>
          {/* upper panel (~62% height): glowing driver-based forecast trend */}
          <div className="cockpit-card flex min-h-[320px] flex-[62] flex-col px-5 pt-4 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Driver-Based Forecast ({horizon}M) - Revenue, EBITDA &amp; FCF
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <div className="font-mono-num hidden items-center gap-3 text-[10.5px] text-[#9AA3B2] xl:flex">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#5BB5D5]" />
                    Revenue
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#E25D52]" />
                    EBITDA
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#46C993]" />
                    FCF
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv(monthly, 'driver_forecast_monthly.csv')}
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
                >
                  <Download className="h-3 w-3" />
                  Forecast CSV
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthly} margin={{ top: 44, right: 28, left: 0, bottom: 2 }}>
                  <defs>
                    <linearGradient id="fcRevFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(91, 181, 213, 0.28)" />
                      <stop offset="100%" stopColor="rgba(91, 181, 213, 0)" />
                    </linearGradient>
                    <linearGradient id="fcEbitdaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(226, 93, 82, 0.22)" />
                      <stop offset="100%" stopColor="rgba(226, 93, 82, 0)" />
                    </linearGradient>
                    <linearGradient id="fcFcfFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(70, 201, 147, 0.22)" />
                      <stop offset="100%" stopColor="rgba(70, 201, 147, 0)" />
                    </linearGradient>
                    <filter id="fcLineGlow" x="-10%" y="-25%" width="120%" height="150%">
                      <feGaussianBlur stdDeviation="2.8" result="blur" />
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
                    minTickGap={26}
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
                    content={<ForecastTrendTooltip />}
                  />
                  <Area
                    type="monotone"
                    dataKey="net_revenue_usd"
                    stroke="#5BB5D5"
                    strokeWidth={2.3}
                    fill="url(#fcRevFill)"
                    filter="url(#fcLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`fc-r-${props.index}`} />;
                      return (
                        <g key={`fc-rl-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={6.5} fill="rgba(91, 181, 213, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={3.2} fill="#5BB5D5" />
                        </g>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="ebitda_usd"
                    stroke="#E25D52"
                    strokeWidth={2.1}
                    fill="url(#fcEbitdaFill)"
                    filter="url(#fcLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`fc-e-${props.index}`} />;
                      return (
                        <g key={`fc-el-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={5.5} fill="rgba(226, 93, 82, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={2.8} fill="#E25D52" />
                        </g>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="fcf_usd"
                    stroke="#46C993"
                    strokeWidth={1.9}
                    fill="url(#fcFcfFill)"
                    filter="url(#fcLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`fc-f-${props.index}`} />;
                      return (
                        <g key={`fc-fl-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={5} fill="rgba(70, 201, 147, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={2.6} fill="#46C993" />
                        </g>
                      );
                    }}
                  />
                  {peakRow && (
                    <ReferenceDot
                      x={peakRow.period}
                      y={peakRow.net_revenue_usd}
                      r={3.5}
                      fill="#5BB5D5"
                      stroke="#F4F6F9"
                      strokeWidth={1.2}
                      label={
                        <ChartCalloutTag
                          title={`Mid: ${formatUsdCompact(peakRow.net_revenue_usd)}`}
                          subtitle={`(${formatMonthLabel(peakRow.period)})`}
                          align="center"
                        />
                      }
                    />
                  )}
                  {latestRow && (
                    <ReferenceDot
                      x={latestRow.period}
                      y={latestRow.net_revenue_usd}
                      r={0}
                      fill="transparent"
                      stroke="none"
                      label={
                        <ChartCalloutTag
                          title={`End: ${formatUsdCompact(latestRow.net_revenue_usd)}`}
                          subtitle={`(${formatMonthLabel(latestRow.period)})`}
                          align="right"
                        />
                      }
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* lower panel (~38% height): scenario comparison grouped bars */}
          <div className="cockpit-card flex min-h-[200px] flex-[38] flex-col px-5 pt-3.5 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Scenario Comparison (Downside / Base / Upside)
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <div className="font-mono-num hidden items-center gap-3 text-[10.5px] text-[#9AA3B2] sm:flex">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#E05A5A]" />
                    Downside
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#5BB5D5]" />
                    Base
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#46C993]" />
                    Upside
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      forecastData.scenario_comparison ?? [],
                      'scenario_comparison.csv',
                    )
                  }
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
                >
                  <Download className="h-3 w-3" />
                  Scenarios CSV
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={scenarioData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
                  barGap={4}
                >
                  <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.06)" />
                  <XAxis
                    dataKey="metric"
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fill: '#9AA3B2',
                      fontSize: 11,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    tickFormatter={(v: number) => formatCompactMillions(v)}
                    tick={{
                      fill: '#8B95A5',
                      fontSize: 10.5,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.035)' }}
                    content={<ScenarioTooltip />}
                  />
                  <Bar
                    dataKey="Downside"
                    fill="#E05A5A"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="Base"
                    fill="#5BB5D5"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="Upside"
                    fill="#46C993"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      }
      belowFold={
        <>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h4 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#9AA3B2]">
              Monthly Forecast GAAP Statement ({horizon}M - {activePreset})
            </h4>
            <button
              type="button"
              onClick={() => downloadCsv(monthly, 'driver_forecast_monthly.csv')}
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
                {monthly.map((row) => (
                  <tr
                    key={row.period}
                    className="transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="py-2 pr-4 text-left text-[#F4F6F9]">{row.period}</td>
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
