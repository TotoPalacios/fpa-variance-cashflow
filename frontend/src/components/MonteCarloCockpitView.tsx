import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  downloadCsv,
  formatPct,
  formatUsdCompact,
  formatUsdExact,
  formatUsdSignedCompact,
} from '../lib/format';
import type { RegionTheme } from '../lib/regions';
import type { MonteCarloResponse, TornadoRow } from '../lib/types';
import {
  ChartCalloutTag,
  CockpitKpiCard,
  CockpitThreeZoneShell,
  formatAxisMonth,
  formatCompactMillions,
  formatMonthLabel,
  MiniImpactBar,
  SparklineArea,
} from './CockpitThreeZoneShell';

interface MonteCarloCockpitViewProps {
  theme: RegionTheme;
  mcData: MonteCarloResponse | null;
  mcPaths: number;
  mcMetric: 'cash' | 'fcf' | 'ebitda' | 'rev';
  onChangeMcMetric: (metric: 'cash' | 'fcf' | 'ebitda' | 'rev') => void;
  tornadoTarget: 'fcf' | 'ebitda';
  onChangeTornadoTarget: (target: 'fcf' | 'ebitda') => void;
  activePreset: string;
  localEntitiesCount: number;
}

interface FanDatum {
  period: string;
  p10: number;
  p50: number;
  p90: number;
  det: number;
  bandBase: number;
  bandWidth: number;
}

function FanTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { payload?: FanDatum }[];
  label?: string;
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const d = payload[0].payload;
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
          <span className="text-[#46C993]">P90 Upside</span>
          <span className="text-[#F4F6F9]">{formatUsdExact(d.p90)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#5BB5D5]">P50 Median</span>
          <span className="text-[#F4F6F9]">{formatUsdExact(d.p50)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#E05A5A]">P10 Downside</span>
          <span className="text-[#F4F6F9]">{formatUsdExact(d.p10)}</span>
        </div>
        <div className="flex items-center justify-between gap-5 border-t border-white/[0.08] pt-1">
          <span className="text-[#9AA3B2]">Deterministic</span>
          <span className="text-zinc-200">{formatUsdExact(d.det)}</span>
        </div>
      </div>
    </div>
  );
}

function TornadoTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: TornadoRow }[];
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const r = payload[0].payload;
  return (
    <div
      className="font-mono-num rounded-xl border border-white/15 px-3.5 py-2.5 text-xs backdrop-blur-md"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.92)' }}
    >
      <div className="mb-1.5 text-[11px] font-medium text-zinc-200">{r.driver}</div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#E05A5A]">Downside Shock</span>
          <span className="text-[#F4F6F9]">{formatUsdSignedCompact(r.downside_impact_usd)}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#46C993]">Upside Shock</span>
          <span className="text-[#F4F6F9]">{formatUsdSignedCompact(r.upside_impact_usd)}</span>
        </div>
        <div className="flex items-center justify-between gap-5 border-t border-white/[0.08] pt-1">
          <span className="text-[#9AA3B2]">Total Spread</span>
          <span className="text-zinc-100">{formatUsdCompact(r.spread_usd)}</span>
        </div>
      </div>
    </div>
  );
}

function shortDriverName(name: string): string {
  return name
    .replace(' (annual)', '')
    .replace(' / Take-Rate', '')
    .replace(' Days', 'd');
}

export function MonteCarloCockpitView({
  theme,
  mcData,
  mcPaths,
  mcMetric,
  onChangeMcMetric,
  tornadoTarget,
  onChangeTornadoTarget,
  activePreset,
  localEntitiesCount,
}: MonteCarloCockpitViewProps) {
  const bands = useMemo(() => mcData?.bands ?? [], [mcData?.bands]);
  const summary = mcData?.summary;

  const { fanData, fanDomain } = useMemo(() => {
    const rows: FanDatum[] = bands.map((b) => {
      const p10 = b[`${mcMetric}_p10_usd`];
      const p50 = b[`${mcMetric}_p50_usd`];
      const p90 = b[`${mcMetric}_p90_usd`];
      const det = b[`${mcMetric}_det_usd`];
      const low = Math.min(p10, p90);
      const high = Math.max(p10, p90);
      return {
        period: b.period,
        p10,
        p50,
        p90,
        det,
        bandBase: low,
        bandWidth: Math.max(high - low, 0),
      };
    });
    if (!rows.length) {
      return { fanData: rows, fanDomain: [0, 1] as [number, number] };
    }
    const minVal = Math.min(...rows.map((r) => Math.min(r.p10, r.det)));
    const maxVal = Math.max(...rows.map((r) => Math.max(r.p90, r.det)));
    const span = Math.max(maxVal - minVal, Math.abs(maxVal) * 0.08, 1);
    return {
      fanData: rows,
      fanDomain: [Math.floor((minVal - span * 0.16) / 1e6) * 1e6, Math.ceil((maxVal + span * 0.28) / 1e6) * 1e6] as [number, number],
    };
  }, [bands, mcMetric]);

  const topTornado = useMemo(() => {
    return (mcData?.tornado ?? []).slice(0, 6).map((row) => ({
      ...row,
      shortDriver: shortDriverName(row.driver),
    }));
  }, [mcData?.tornado]);

  const lastIdx = Math.max(fanData.length - 1, 0);
  const latestFan = fanData.length ? fanData[fanData.length - 1] : null;

  const p50Series = bands.map((b) => b.cash_p50_usd);
  const p90Series = bands.map((b) => b.cash_p90_usd);
  const p10Series = bands.map((b) => b.cash_p10_usd);

  if (!mcData) {
    return (
      <CockpitThreeZoneShell
        theme={theme}
        activePreset={activePreset}
        localEntitiesCount={localEntitiesCount}
        leftColumn={
          <>
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="cockpit-card flex flex-1 animate-pulse items-center px-4 py-3"
              >
                <div className="space-y-2 w-full">
                  <div className="h-2.5 w-24 rounded bg-white/[0.08]" />
                  <div className="h-6 w-32 rounded bg-white/[0.12]" />
                  <div className="h-2 w-20 rounded bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </>
        }
        centerColumn={
          <>
            <div className="cockpit-card flex min-h-[320px] flex-[58] items-center justify-center px-5">
              <div className="font-mono-num text-xs tracking-wider text-[#9AA3B2]">
                Simulating {mcPaths.toLocaleString('en-US')} Cholesky paths...
              </div>
            </div>
            <div className="cockpit-card flex min-h-[200px] flex-[42] animate-pulse items-center justify-center px-5">
              <div className="h-24 w-3/4 rounded-lg bg-white/[0.04]" />
            </div>
          </>
        }
      />
    );
  }

  const runwayRatio = summary
    ? Math.min(summary.p10_runway_months / Math.max(summary.horizon_months, 1), 1)
    : 1;
  const probNeg = summary?.prob_negative_cash ?? 0;

  return (
    <CockpitThreeZoneShell
      theme={theme}
      activePreset={activePreset}
      localEntitiesCount={localEntitiesCount}
      leftColumn={
        <>
          <CockpitKpiCard
            label="P50 Median Cash"
            value={summary ? formatUsdCompact(summary.p50_ending_cash_usd) : '...'}
            subtitle={`${mcPaths.toLocaleString('en-US')} Cholesky paths`}
            subtitleColor="#5BB5D5"
            visual={<SparklineArea values={p50Series} color="#5BB5D5" id="mc-p50" />}
          />
          <CockpitKpiCard
            label="P90 Upside Cash"
            value={summary ? formatUsdCompact(summary.p90_ending_cash_usd) : '...'}
            subtitle="90th percentile tail"
            subtitleColor="#46C993"
            visual={<SparklineArea values={p90Series} color="#46C993" id="mc-p90" />}
          />
          <CockpitKpiCard
            label="P10 Downside Cash"
            value={summary ? formatUsdCompact(summary.p10_ending_cash_usd) : '...'}
            subtitle="10th percentile tail"
            subtitleColor="#E05A5A"
            visual={<SparklineArea values={p10Series} color="#E25D52" id="mc-p10" />}
          />
          <CockpitKpiCard
            label="P10 Minimum Cash"
            value={summary ? formatUsdCompact(summary.p10_min_cash_usd) : '...'}
            subtitle="Worst trough on path"
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={p10Series} color="#8A99A8" id="mc-min" />}
          />
          <CockpitKpiCard
            label="Prob. Negative Cash"
            value={summary ? formatPct(probNeg) : '...'}
            subtitle={
              summary ? `P10 Runway ${summary.p10_runway_months.toFixed(0)}M` : ''
            }
            subtitleColor={probNeg === 0 ? '#46C993' : '#E05A5A'}
            visual={
              <MiniImpactBar
                ratio={runwayRatio}
                color={probNeg === 0 ? '#46C993' : '#E25D52'}
                topLabel="RUNWAY"
                bottomLabel={
                  summary
                    ? `${summary.p10_runway_months.toFixed(0)}/${summary.horizon_months}M`
                    : ''
                }
              />
            }
          />
        </>
      }
      centerColumn={
        <>
          {/* upper panel (~58% height): stochastic distribution fan */}
          <div className="cockpit-card flex min-h-[300px] flex-[58] flex-col px-5 pt-4 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Stochastic Distribution Fan ({mcPaths.toLocaleString('en-US')} Paths)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="cockpit-pill inline-flex rounded-full p-0.5">
                  {(
                    [
                      ['cash', 'Cash'],
                      ['fcf', 'FCF'],
                      ['ebitda', 'EBITDA'],
                      ['rev', 'Rev'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onChangeMcMetric(k)}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] transition-colors ${
                        mcMetric === k
                          ? 'bg-white/[0.14] font-medium text-[#F4F6F9]'
                          : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv(bands, 'monte_carlo_bands.csv')}
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
                >
                  <Download className="h-3 w-3" />
                  Bands CSV
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={fanData} margin={{ top: 44, right: 28, left: 0, bottom: 2 }}>
                  <defs>
                    <filter id="mcLineGlow" x="-10%" y="-25%" width="120%" height="150%">
                      <feGaussianBlur stdDeviation="2.6" result="blur" />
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
                    width={54}
                    tickFormatter={(v: number) => formatCompactMillions(v)}
                    domain={fanDomain}
                    allowDataOverflow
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
                    content={<FanTooltip />}
                  />
                  <Area
                    type="monotone"
                    dataKey="bandBase"
                    stackId="fan"
                    stroke="none"
                    fill="transparent"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="bandWidth"
                    stackId="fan"
                    stroke="none"
                    fill="rgba(91, 181, 213, 0.16)"
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="p90"
                    stroke="#46C993"
                    strokeWidth={1.4}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="p10"
                    stroke="#E05A5A"
                    strokeWidth={1.4}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="det"
                    stroke="rgba(226, 232, 240, 0.55)"
                    strokeWidth={1.25}
                    strokeDasharray="2 3"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="p50"
                    stroke="#5BB5D5"
                    strokeWidth={2.4}
                    filter="url(#mcLineGlow)"
                    isAnimationActive={false}
                    dot={(props) => {
                      if (props.index !== lastIdx) return <g key={`mc-d-${props.index}`} />;
                      return (
                        <g key={`mc-last-${props.index}`}>
                          <circle cx={props.cx} cy={props.cy} r={6.5} fill="rgba(91, 181, 213, 0.35)" />
                          <circle cx={props.cx} cy={props.cy} r={3.2} fill="#5BB5D5" />
                        </g>
                      );
                    }}
                  />
                  {latestFan && (
                    <ReferenceDot
                      x={latestFan.period}
                      y={latestFan.p50}
                      r={0}
                      fill="transparent"
                      stroke="none"
                      label={
                        <ChartCalloutTag
                          title={`P50: ${formatUsdCompact(latestFan.p50)}`}
                          subtitle={`(${formatMonthLabel(latestFan.period)})`}
                          align="right"
                        />
                      }
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* lower panel (~42% height): oat tornado sensitivity */}
          <div className="cockpit-card flex min-h-[210px] flex-[42] flex-col px-5 pt-3.5 pb-2.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                OAT Tornado Sensitivity (Top 6 Drivers)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="cockpit-pill inline-flex rounded-full p-0.5">
                  {(
                    [
                      ['fcf', 'FCF'],
                      ['ebitda', 'EBITDA'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onChangeTornadoTarget(k)}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] transition-colors ${
                        tornadoTarget === k
                          ? 'bg-white/[0.14] font-medium text-[#F4F6F9]'
                          : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(mcData.tornado ?? [], `tornado_${tornadoTarget}.csv`)
                  }
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
                >
                  <Download className="h-3 w-3" />
                  Tornado CSV
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topTornado}
                  layout="vertical"
                  stackOffset="sign"
                  margin={{ top: 4, right: 18, left: 6, bottom: 2 }}
                >
                  <CartesianGrid horizontal={false} stroke="rgba(255, 255, 255, 0.06)" />
                  <XAxis
                    type="number"
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatUsdSignedCompact(v)}
                    tick={{
                      fill: '#8B95A5',
                      fontSize: 10,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortDriver"
                    axisLine={false}
                    tickLine={false}
                    width={158}
                    tick={{
                      fill: '#CBD5E1',
                      fontSize: 10.5,
                      fontFamily: 'Inter, sans-serif',
                    }}
                  />
                  <ReferenceLine x={0} stroke="rgba(255, 255, 255, 0.25)" />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.035)' }}
                    content={<TornadoTooltip />}
                  />
                  <Bar
                    dataKey="downside_impact_usd"
                    stackId="t"
                    fill="#E05A5A"
                    radius={[3, 0, 0, 3]}
                    maxBarSize={14}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="upside_impact_usd"
                    stackId="t"
                    fill="#46C993"
                    radius={[0, 3, 3, 0]}
                    maxBarSize={14}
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
              Full OAT Tornado Sensitivity ({tornadoTarget === 'fcf' ? 'Cumulative FCF' : 'Cumulative EBITDA'})
            </h4>
            <button
              type="button"
              onClick={() => downloadCsv(mcData.tornado ?? [], `tornado_${tornadoTarget}.csv`)}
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
                  <th className="py-2.5 pr-4 text-left">Driver</th>
                  <th className="px-3 py-2.5">Base Value</th>
                  <th className="px-3 py-2.5">Minus Shock</th>
                  <th className="px-3 py-2.5">Plus Shock</th>
                  <th className="px-3 py-2.5">Downside</th>
                  <th className="px-3 py-2.5">Upside</th>
                  <th className="py-2.5 pl-3">Spread</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                {(mcData.tornado ?? []).map((row) => (
                  <tr key={row.field} className="transition-colors hover:bg-white/[0.03]">
                    <td className="py-2 pr-4 text-left text-[#F4F6F9]">{row.driver}</td>
                    <td className="px-3 py-2">{formatUsdCompact(row.base_value_usd)}</td>
                    <td className="px-3 py-2">{formatUsdCompact(row.minus_shock_value_usd)}</td>
                    <td className="px-3 py-2">{formatUsdCompact(row.plus_shock_value_usd)}</td>
                    <td className="px-3 py-2 text-[#E05A5A]">
                      {formatUsdSignedCompact(row.downside_impact_usd)}
                    </td>
                    <td className="px-3 py-2 text-[#46C993]">
                      {formatUsdSignedCompact(row.upside_impact_usd)}
                    </td>
                    <td className="py-2 pl-3 font-semibold text-[#5BB5D5]">
                      {formatUsdCompact(row.spread_usd)}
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
