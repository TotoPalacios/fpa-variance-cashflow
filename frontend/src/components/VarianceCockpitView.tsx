import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  downloadCsv,
  formatSci,
  formatSignedPct,
  formatUsdCompact,
  formatUsdExact,
  formatUsdSignedCompact,
} from '../lib/format';
import type { RegionTheme } from '../lib/regions';
import type { BridgeSummaryRow, VarianceResponse } from '../lib/types';
import {
  CockpitKpiCard,
  CockpitThreeZoneShell,
  formatCompactMillions,
  MiniImpactBar,
  shortSegmentName,
} from './CockpitThreeZoneShell';

interface VarianceCockpitViewProps {
  theme: RegionTheme;
  varianceData: VarianceResponse;
  metric: 'revenue' | 'gross_profit';
  onChangeMetric: (metric: 'revenue' | 'gross_profit') => void;
  activePreset: string;
  localEntitiesCount: number;
}

interface WaterfallDatum {
  step: string;
  shortStep: string;
  amount: number;
  range: [number, number];
  isTotal: boolean;
  fill: string;
  labelTop: string;
}

function shortStepName(step: string): string {
  if (step === 'Price / Take-Rate') return 'Price';
  if (step === 'FX Translation') return 'FX';
  return step;
}

function WaterfallTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: WaterfallDatum }[];
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const d = payload[0].payload;
  return (
    <div
      className="font-mono-num rounded-xl border border-white/15 px-3.5 py-2.5 text-xs backdrop-blur-md"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.92)' }}
    >
      <div className="mb-1 text-[11px] font-medium tracking-wider text-zinc-200">{d.step}</div>
      <div className="flex items-center justify-between gap-5">
        <span className="flex items-center gap-1.5 text-[#9AA3B2]">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.fill }} />
          {d.isTotal ? 'Total' : 'Variance Effect'}
        </span>
        <span className="font-semibold text-[#F4F6F9]">
          {d.isTotal ? formatUsdExact(d.amount) : formatUsdSignedCompact(d.amount)}
        </span>
      </div>
    </div>
  );
}

function AttributionBars({
  title,
  rows,
  labelKey,
}: {
  title: string;
  rows: BridgeSummaryRow[];
  labelKey: 'business_line' | 'currency';
}) {
  const maxAbs = Math.max(
    ...rows.map((r) => Math.abs(r.total_variance_usd)),
    1,
  );

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="mb-2 text-[10px] font-medium tracking-[0.08em] uppercase text-[#8B95A5]">
        {title}
      </div>
      <div className="flex flex-1 flex-col justify-center gap-2.5">
        {rows.length === 0 ? (
          <div className="text-[11px] text-[#7B8494]">No attribution rows</div>
        ) : (
          rows.map((row) => {
            const rawLabel = (row[labelKey] ?? '') as string;
            const val = row.total_variance_usd;
            const isPos = val >= 0;
            const widthPct = Math.max(Math.round((Math.abs(val) / maxAbs) * 100), 6);
            const color = isPos ? '#46C993' : '#E25D52';

            return (
              <div
                key={rawLabel}
                className="grid grid-cols-[74px_1fr_68px] items-center gap-2.5"
              >
                <span
                  className="truncate text-[11px] font-medium text-[#CBD5E1]"
                  title={rawLabel}
                >
                  {labelKey === 'business_line' ? shortSegmentName(rawLabel) : rawLabel}
                </span>
                <div className="relative h-[12px] w-full overflow-hidden rounded-full bg-white/[0.05]">
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-white/25"
                  />
                  {isPos ? (
                    <div
                      className="absolute inset-y-0 left-1/2 rounded-r-full transition-all duration-300"
                      style={{
                        width: `${widthPct / 2}%`,
                        backgroundColor: color,
                        boxShadow: `0 0 8px ${color}55`,
                      }}
                    />
                  ) : (
                    <div
                      className="absolute inset-y-0 right-1/2 rounded-l-full transition-all duration-300"
                      style={{
                        width: `${widthPct / 2}%`,
                        backgroundColor: color,
                        boxShadow: `0 0 8px ${color}55`,
                      }}
                    />
                  )}
                </div>
                <span
                  className="font-mono-num text-right text-[10.5px] font-semibold"
                  style={{ color }}
                >
                  {formatUsdSignedCompact(val)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function VarianceCockpitView({
  theme,
  varianceData,
  metric,
  onChangeMetric,
  activePreset,
  localEntitiesCount,
}: VarianceCockpitViewProps) {
  const [zoomed, setZoomed] = useState(true);
  const summary = varianceData.summary;

  const { chartData, yDomain } = useMemo(() => {
    const steps = varianceData.waterfall ?? [];
    let running = 0;
    const rows: WaterfallDatum[] = [];

    for (const s of steps) {
      if (s.measure === 'absolute' || s.measure === 'total') {
        rows.push({
          step: s.step,
          shortStep: shortStepName(s.step),
          amount: s.amount_usd,
          range: [0, s.amount_usd],
          isTotal: true,
          fill: '#5BB5D5',
          labelTop: formatUsdCompact(s.amount_usd),
        });
        if (s.measure === 'absolute') running = s.amount_usd;
      } else {
        const start = running;
        const end = running + s.amount_usd;
        running = end;
        rows.push({
          step: s.step,
          shortStep: shortStepName(s.step),
          amount: s.amount_usd,
          range: [Math.min(start, end), Math.max(start, end)],
          isTotal: false,
          fill: s.amount_usd >= 0 ? '#46C993' : '#E25D52',
          labelTop: formatUsdSignedCompact(s.amount_usd),
        });
      }
    }

    if (!rows.length) {
      return { chartData: [], yDomain: [0, 1] as [number, number] };
    }

    const totalMax = Math.max(...rows.map((r) => Math.max(r.range[0], r.range[1])));
    const totalMin = Math.min(...rows.map((r) => Math.min(r.range[0], r.range[1])));
    const bridgeVals = rows.flatMap((r) =>
      r.isTotal ? [r.amount] : [r.range[0], r.range[1]],
    );
    const bMin = Math.min(...bridgeVals);
    const bMax = Math.max(...bridgeVals);
    const deltaSpan = Math.max(bMax - bMin, Math.abs(bMax) * 0.015, 1);

    if (zoomed) {
      const zMin = Math.max(0, bMin - deltaSpan * 0.42);
      const zMax = bMax + deltaSpan * 0.36;
      const zoomedRows = rows.map((r) =>
        r.isTotal ? { ...r, range: [zMin, r.amount] as [number, number] } : r,
      );
      return {
        chartData: zoomedRows,
        yDomain: [zMin, zMax] as [number, number],
      };
    }
    return {
      chartData: rows,
      yDomain: [Math.min(0, totalMin * 1.05), totalMax * 1.16] as [number, number],
    };
  }, [varianceData.waterfall, zoomed]);

  const budgetVal = summary?.budget_usd ?? 0;
  const volMixVal = (summary?.volume_effect_usd ?? 0) + (summary?.mix_effect_usd ?? 0);
  const priceVal = summary?.price_effect_usd ?? 0;
  const fxVal = summary?.fx_effect_usd ?? 0;
  const actualVal = summary?.actual_usd ?? 0;
  const totalVar = summary?.total_variance_usd ?? 0;
  const totalVarPct = budgetVal > 0 ? totalVar / budgetVal : 0;

  const maxEffectAbs = Math.max(
    Math.abs(volMixVal),
    Math.abs(priceVal),
    Math.abs(fxVal),
    Math.abs(totalVar),
    1,
  );
  const residualPassed = varianceData.reconciliation?.passed ?? true;

  return (
    <CockpitThreeZoneShell
      theme={theme}
      activePreset={activePreset}
      localEntitiesCount={localEntitiesCount}
      leftColumn={
        <>
          <CockpitKpiCard
            label={`Budget ${metric === 'revenue' ? 'Revenue' : 'GP'}`}
            value={summary ? formatUsdCompact(budgetVal) : '...'}
            subtitle="Plan baseline (USD)"
            subtitleColor="#9AA3B2"
            visual={
              <MiniImpactBar
                ratio={budgetVal > 0 ? Math.min(budgetVal / Math.max(budgetVal, actualVal), 1) : 0}
                color="#5BB5D5"
                topLabel="BASE"
                bottomLabel="100%"
              />
            }
          />
          <CockpitKpiCard
            label="Volume & Mix"
            value={summary ? formatUsdSignedCompact(volMixVal) : '...'}
            subtitle={
              summary
                ? `V ${(summary.volume_effect_usd / 1_000_000) >= 0 ? '+' : ''}${(summary.volume_effect_usd / 1_000_000).toFixed(2)}M / M ${(summary.mix_effect_usd / 1_000_000) >= 0 ? '+' : ''}${(summary.mix_effect_usd / 1_000_000).toFixed(2)}M`
                : ''
            }
            subtitleColor={volMixVal >= 0 ? '#46C993' : '#E05A5A'}
            visual={
              <MiniImpactBar
                ratio={volMixVal / maxEffectAbs}
                color={volMixVal >= 0 ? '#46C993' : '#E25D52'}
                signed
                topLabel="DELTA"
                bottomLabel={budgetVal > 0 ? formatSignedPct(volMixVal / budgetVal, 2) : '0.0%'}
              />
            }
          />
          <CockpitKpiCard
            label="Price / Take-Rate"
            value={summary ? formatUsdSignedCompact(priceVal) : '...'}
            subtitle={priceVal >= 0 ? 'Favorable realization' : 'Rate compression'}
            subtitleColor={priceVal >= 0 ? '#46C993' : '#E05A5A'}
            visual={
              <MiniImpactBar
                ratio={priceVal / maxEffectAbs}
                color={priceVal >= 0 ? '#46C993' : '#E25D52'}
                signed
                topLabel="RATE"
                bottomLabel={budgetVal > 0 ? formatSignedPct(priceVal / budgetVal, 2) : '0.0%'}
              />
            }
          />
          <CockpitKpiCard
            label="FX Translation"
            value={summary ? formatUsdSignedCompact(fxVal) : '...'}
            subtitle={fxVal >= 0 ? 'Currency tailwind' : 'Currency headwind'}
            subtitleColor={fxVal >= 0 ? '#46C993' : '#E05A5A'}
            visual={
              <MiniImpactBar
                ratio={fxVal / maxEffectAbs}
                color={fxVal >= 0 ? '#46C993' : '#E25D52'}
                signed
                topLabel="FX"
                bottomLabel={budgetVal > 0 ? formatSignedPct(fxVal / budgetVal, 2) : '0.0%'}
              />
            }
          />
          <CockpitKpiCard
            label={`Actual ${metric === 'revenue' ? 'Revenue' : 'GP'}`}
            value={summary ? formatUsdCompact(actualVal) : '...'}
            subtitle={`${formatUsdSignedCompact(totalVar)} (${formatSignedPct(totalVarPct)})`}
            subtitleColor={totalVar >= 0 ? '#46C993' : '#E05A5A'}
            visual={
              <MiniImpactBar
                ratio={totalVar / maxEffectAbs}
                color={totalVar >= 0 ? '#5BB5D5' : '#E25D52'}
                signed
                topLabel="NET VAR"
                bottomLabel={formatSignedPct(totalVarPct, 2)}
              />
            }
          />
        </>
      }
      centerColumn={
        <>
          {/* upper panel (~65% height): pvm + fx waterfall bridge */}
          <div className="cockpit-card flex min-h-[320px] flex-[65] flex-col px-5 pt-4 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                  PVM + FX Variance Bridge
                </h3>
                {varianceData.reconciliation && (
                  <span
                    className={`font-mono-num rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                      residualPassed
                        ? 'border-emerald-400/25 bg-emerald-500/15 text-[#46C993]'
                        : 'border-rose-400/25 bg-rose-500/15 text-[#F87171]'
                    }`}
                  >
                    Residual {formatSci(varianceData.reconciliation.max_residual)}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="cockpit-pill inline-flex rounded-full p-0.5">
                  {(
                    [
                      ['revenue', 'Net Revenue'],
                      ['gross_profit', 'Gross Profit'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onChangeMetric(k)}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] transition-colors ${
                        metric === k
                          ? 'bg-white/[0.14] font-medium text-[#F4F6F9]'
                          : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="cockpit-pill inline-flex rounded-full p-0.5">
                  <button
                    type="button"
                    onClick={() => setZoomed(true)}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] transition-colors ${
                      zoomed
                        ? 'bg-white/[0.14] font-medium text-[#F4F6F9]'
                        : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                    }`}
                  >
                    Zoom
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomed(false)}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] transition-colors ${
                      !zoomed
                        ? 'bg-white/[0.14] font-medium text-[#F4F6F9]'
                        : 'text-[#94A0B0] hover:text-[#F4F6F9]'
                    }`}
                  >
                    $0
                  </button>
                </div>
              </div>
            </div>

            <div className="mb-1 flex items-center gap-4 text-[10.5px] font-mono-num text-[#9AA3B2]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#5BB5D5]" />
                Budget / Actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#46C993]" />
                Favorable
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#E25D52]" />
                Unfavorable
              </span>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 26, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid vertical={false} stroke="rgba(255, 255, 255, 0.06)" />
                  <XAxis
                    dataKey="shortStep"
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
                    width={56}
                    domain={yDomain}
                    allowDataOverflow
                    tickFormatter={(v: number) => formatCompactMillions(v)}
                    tick={{
                      fill: '#8B95A5',
                      fontSize: 11,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                  <ReferenceLine
                    y={budgetVal}
                    stroke="rgba(203, 213, 225, 0.28)"
                    strokeDasharray="4 4"
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.035)' }}
                    content={<WaterfallTooltip />}
                  />
                  <Bar
                    dataKey="range"
                    radius={[5, 5, 5, 5]}
                    maxBarSize={56}
                    isAnimationActive={false}
                  >
                    {chartData.map((entry) => (
                      <Cell key={entry.step} fill={entry.fill} />
                    ))}
                    <LabelList
                      dataKey="labelTop"
                      position="top"
                      offset={8}
                      fill="#E2E8F0"
                      fontSize={10.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={600}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* lower panel (~35% height): attribution by business line & currency */}
          <div className="cockpit-card flex min-h-[192px] flex-[35] flex-col justify-between px-5 py-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Variance Attribution by Line &amp; Currency
              </h3>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(varianceData.grain ?? [], `pvm_fx_bridge_${metric}.csv`)
                }
                className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
              >
                <Download className="h-3 w-3" />
                Export Bridge CSV
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-5 sm:grid-cols-2">
              <AttributionBars
                title="By Business Line"
                rows={varianceData.by_business_line ?? []}
                labelKey="business_line"
              />
              <div className="h-full sm:border-l sm:border-white/[0.08] sm:pl-5">
                <AttributionBars
                  title="By Currency"
                  rows={varianceData.by_currency ?? []}
                  labelKey="currency"
                />
              </div>
            </div>
          </div>
        </>
      }
      belowFold={
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="cockpit-card overflow-x-auto px-5 py-4">
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.09em] uppercase text-[#9AA3B2]">
              By Business Line (USD)
            </h4>
            <table className="font-mono-num w-full text-right text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10.5px] tracking-[0.08em] uppercase text-[#9AA3B2]">
                  <th className="py-2 pr-3 text-left">Line</th>
                  <th className="px-2 py-2">Volume</th>
                  <th className="px-2 py-2">Mix</th>
                  <th className="px-2 py-2">Price</th>
                  <th className="px-2 py-2">FX</th>
                  <th className="py-2 pl-2">Total Var</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                {(varianceData.by_business_line ?? []).map((row) => (
                  <tr
                    key={row.business_line}
                    className="transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="py-2 pr-3 text-left text-[#F4F6F9]">{row.business_line}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.volume_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.mix_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.price_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.fx_effect_usd)}</td>
                    <td
                      className={`py-2 pl-2 font-semibold ${
                        row.total_variance_usd >= 0 ? 'text-[#46C993]' : 'text-[#E05A5A]'
                      }`}
                    >
                      {formatUsdSignedCompact(row.total_variance_usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="cockpit-card overflow-x-auto px-5 py-4">
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.09em] uppercase text-[#9AA3B2]">
              By Currency (USD)
            </h4>
            <table className="font-mono-num w-full text-right text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10.5px] tracking-[0.08em] uppercase text-[#9AA3B2]">
                  <th className="py-2 pr-3 text-left">CCY</th>
                  <th className="px-2 py-2">Volume</th>
                  <th className="px-2 py-2">Mix</th>
                  <th className="px-2 py-2">Price</th>
                  <th className="px-2 py-2">FX</th>
                  <th className="py-2 pl-2">Total Var</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                {(varianceData.by_currency ?? []).map((row) => (
                  <tr
                    key={row.currency}
                    className="transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="py-2 pr-3 text-left text-[#F4F6F9]">{row.currency}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.volume_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.mix_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.price_effect_usd)}</td>
                    <td className="px-2 py-2">{formatUsdSignedCompact(row.fx_effect_usd)}</td>
                    <td
                      className={`py-2 pl-2 font-semibold ${
                        row.total_variance_usd >= 0 ? 'text-[#46C993]' : 'text-[#E05A5A]'
                      }`}
                    >
                      {formatUsdSignedCompact(row.total_variance_usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      }
    />
  );
}
