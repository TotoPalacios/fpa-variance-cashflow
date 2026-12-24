import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatUsdCompact,
  formatUsdExact,
  formatUsdSignedCompact,
} from '../lib/format';
import type {
  MonteCarloBandRow,
  ScenarioRow,
  TornadoRow,
  WaterfallStep,
} from '../lib/types';

const AXIS_TICK = {
  fill: 'rgba(161,161,170,0.75)',
  fontSize: 11,
  fontFamily: 'JetBrains Mono, monospace',
};

/* 1. pvm + fx 6-step waterfall chart */
export function WaterfallChart({
  steps,
  title,
}: {
  steps: WaterfallStep[];
  title: string;
}) {
  let running = 0;
  const chartData = steps.map((s) => {
    if (s.measure === 'absolute' || s.measure === 'total') {
      running = s.amount_usd;
      return {
        step: s.step,
        base: 0,
        bar: s.amount_usd,
        raw: s.amount_usd,
        measure: s.measure,
        color: 'rgba(228, 228, 231, 0.84)',
      };
    }
    const prev = running;
    running += s.amount_usd;
    const base = Math.min(prev, running);
    const bar = Math.abs(s.amount_usd);
    return {
      step: s.step,
      base,
      bar,
      raw: s.amount_usd,
      measure: s.measure,
      color: s.amount_usd >= 0 ? '#34D399' : '#F43F5E',
    };
  });

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">{title}</h3>
        <div className="font-mono-num flex items-center gap-4 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-zinc-200/85" />
            Budget / Actual
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-emerald-400" />
            Favorable
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-rose-500" />
            Unfavorable
          </span>
        </div>
      </div>

      <div className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 14, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis dataKey="step" axisLine={false} tickLine={false} tick={AXIS_TICK} />
            <YAxis
              tickFormatter={(v: number) => formatUsdCompact(v)}
              axisLine={false}
              tickLine={false}
              width={68}
              tick={AXIS_TICK}
            />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.03)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof chartData)[number];
                return (
                  <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2 text-xs backdrop-blur-md">
                    <div className="text-[11px] text-zinc-400">{d.step}</div>
                    <div
                      className="mt-1 text-sm font-medium"
                      style={{ color: d.color }}
                    >
                      {d.measure === 'relative'
                        ? formatUsdSignedCompact(d.raw)
                        : formatUsdCompact(d.raw)}
                    </div>
                    <div className="text-[11px] text-zinc-500">{formatUsdExact(d.raw)}</div>
                  </div>
                );
              }}
            />
            <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
            <Bar
              dataKey="bar"
              stackId="wf"
              radius={[3, 3, 3, 3]}
              maxBarSize={56}
              isAnimationActive={false}
            >
              {chartData.map((entry, idx) => (
                <Cell key={idx} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* 2. scenario comparison grouped bar chart */
export function ScenarioComparisonChart({
  rows,
  accent,
}: {
  rows: ScenarioRow[];
  accent: string;
}) {
  const byScen = Object.fromEntries(rows.map((r) => [r.scenario, r]));
  const data = [
    {
      metric: 'Cumulative Revenue',
      Downside: byScen.Downside?.cumulative_revenue_usd ?? 0,
      Base: byScen.Base?.cumulative_revenue_usd ?? 0,
      Upside: byScen.Upside?.cumulative_revenue_usd ?? 0,
    },
    {
      metric: 'Cumulative EBITDA',
      Downside: byScen.Downside?.cumulative_ebitda_usd ?? 0,
      Base: byScen.Base?.cumulative_ebitda_usd ?? 0,
      Upside: byScen.Upside?.cumulative_ebitda_usd ?? 0,
    },
    {
      metric: 'Cumulative FCF',
      Downside: byScen.Downside?.cumulative_fcf_usd ?? 0,
      Base: byScen.Base?.cumulative_fcf_usd ?? 0,
      Upside: byScen.Upside?.cumulative_fcf_usd ?? 0,
    },
    {
      metric: 'Ending Cash',
      Downside: byScen.Downside?.ending_cash_usd ?? 0,
      Base: byScen.Base?.ending_cash_usd ?? 0,
      Upside: byScen.Upside?.ending_cash_usd ?? 0,
    },
  ];

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">
          Scenario Comparison (Downside / Base / Upside)
        </h3>
        <div className="font-mono-num flex items-center gap-4 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-rose-500/80" />
            Downside
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: accent }} />
            Base
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-emerald-400/85" />
            Upside
          </span>
        </div>
      </div>

      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis dataKey="metric" axisLine={false} tickLine={false} tick={AXIS_TICK} />
            <YAxis
              tickFormatter={(v: number) => formatUsdCompact(v)}
              axisLine={false}
              tickLine={false}
              width={68}
              tick={AXIS_TICK}
            />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.03)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2.5 text-xs backdrop-blur-md">
                    <div className="mb-1.5 text-[11px] text-zinc-400">{label}</div>
                    {payload.map((item) => (
                      <div
                        key={String(item.name)}
                        className="flex items-center justify-between gap-5 py-0.5"
                      >
                        <span className="text-zinc-400">{item.name}</span>
                        <span className="text-zinc-100">
                          {formatUsdExact(Number(item.value ?? 0))}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="Downside"
              fill="rgba(244, 63, 94, 0.72)"
              radius={[3, 3, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
            <Bar
              dataKey="Base"
              fill={accent}
              fillOpacity={0.88}
              radius={[3, 3, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
            <Bar
              dataKey="Upside"
              fill="rgba(52, 211, 153, 0.80)"
              radius={[3, 3, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* 3. monte carlo p10 / p50 / p90 fan chart with deterministic overlay */
export function MonteCarloFanChart({
  bands,
  metric,
  accent,
  glowRgb,
}: {
  bands: MonteCarloBandRow[];
  metric: 'cash' | 'fcf' | 'ebitda' | 'rev';
  accent: string;
  glowRgb: string;
}) {
  const labels: Record<typeof metric, string> = {
    cash: 'Ending Cash (USD)',
    fcf: 'Free Cash Flow (USD)',
    ebitda: 'EBITDA (USD)',
    rev: 'Net Revenue (USD)',
  };

  const chartData = bands.map((row) => {
    const p10 = row[`${metric}_p10_usd`];
    const p50 = row[`${metric}_p50_usd`];
    const p90 = row[`${metric}_p90_usd`];
    const det = row[`${metric}_det_usd`];
    return {
      period: row.period,
      p10,
      p50,
      p90,
      det,
      bandRange: [p10, p90] as [number, number],
    };
  });

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">
          Monte Carlo Distribution - {labels[metric]}
        </h3>
        <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-3 rounded-xs"
              style={{ backgroundColor: `rgba(${glowRgb}, 0.25)` }}
            />
            P10 - P90 Band
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3" style={{ backgroundColor: accent }} />
            P50 Median
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 border-t border-dashed border-zinc-200" />
            Deterministic
          </span>
        </div>
      </div>

      <div className="h-[340px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis
              dataKey="period"
              axisLine={false}
              tickLine={false}
              minTickGap={22}
              tick={AXIS_TICK}
            />
            <YAxis
              tickFormatter={(v: number) => formatUsdCompact(v)}
              axisLine={false}
              tickLine={false}
              width={68}
              tick={AXIS_TICK}
            />
            <Tooltip
              cursor={{
                stroke: 'rgba(255,255,255,0.35)',
                strokeWidth: 1,
                strokeDasharray: '3 4',
              }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as (typeof chartData)[number];
                return (
                  <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2.5 text-xs backdrop-blur-md">
                    <div className="mb-1.5 text-[11px] text-zinc-400">{label}</div>
                    <div className="flex justify-between gap-6 py-0.5">
                      <span className="text-emerald-400">P90 Upside</span>
                      <span className="text-zinc-100">{formatUsdExact(d.p90)}</span>
                    </div>
                    <div className="flex justify-between gap-6 py-0.5">
                      <span style={{ color: accent }}>P50 Median</span>
                      <span className="text-zinc-100">{formatUsdExact(d.p50)}</span>
                    </div>
                    <div className="flex justify-between gap-6 py-0.5">
                      <span className="text-rose-400">P10 Downside</span>
                      <span className="text-zinc-100">{formatUsdExact(d.p10)}</span>
                    </div>
                    <div className="mt-1 flex justify-between gap-6 pt-1 text-[11px]">
                      <span className="text-zinc-400">Deterministic</span>
                      <span className="text-zinc-200">{formatUsdExact(d.det)}</span>
                    </div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="bandRange"
              stroke="none"
              fill={`rgba(${glowRgb}, 0.18)`}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="p90"
              stroke="rgba(52, 211, 153, 0.55)"
              strokeWidth={1.2}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="p10"
              stroke="rgba(244, 63, 94, 0.55)"
              strokeWidth={1.2}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="p50"
              stroke={accent}
              strokeWidth={2.4}
              dot={false}
              activeDot={{ r: 4, fill: accent, stroke: '#ffffff', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="det"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth={1.4}
              strokeDasharray="2 4"
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* 4. oat tornado horizontal sensitivity chart */
export function TornadoChart({
  rows,
  targetLabel,
}: {
  rows: TornadoRow[];
  targetLabel: string;
}) {
  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">
          OAT Tornado Sensitivity - {targetLabel} Impact vs Base
        </h3>
        <div className="font-mono-num flex items-center gap-4 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-rose-500/85" />
            Downside vs Base
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-emerald-400/85" />
            Upside vs Base
          </span>
        </div>
      </div>

      <div className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            stackOffset="sign"
            margin={{ top: 8, right: 24, left: 10, bottom: 8 }}
          >
            <CartesianGrid
              horizontal={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis
              type="number"
              tickFormatter={(v: number) => formatUsdSignedCompact(v)}
              axisLine={false}
              tickLine={false}
              tick={AXIS_TICK}
            />
            <YAxis
              type="category"
              dataKey="driver"
              axisLine={false}
              tickLine={false}
              width={185}
              tick={{
                fill: 'rgba(212,212,216,0.85)',
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
            <ReferenceLine x={0} stroke="rgba(255,255,255,0.3)" />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.03)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as TornadoRow;
                return (
                  <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2.5 text-xs backdrop-blur-md">
                    <div className="mb-1 text-[11px] text-zinc-300">{d.driver}</div>
                    <div className="flex justify-between gap-5 py-0.5">
                      <span className="text-emerald-400">Upside</span>
                      <span className="text-zinc-100">
                        {formatUsdSignedCompact(d.upside_impact_usd)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-5 py-0.5">
                      <span className="text-rose-400">Downside</span>
                      <span className="text-zinc-100">
                        {formatUsdSignedCompact(d.downside_impact_usd)}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between gap-5 pt-1 text-[11px] text-zinc-400">
                      <span>Total Spread</span>
                      <span className="text-zinc-200">{formatUsdCompact(d.spread_usd)}</span>
                    </div>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="downside_impact_usd"
              stackId="t"
              fill="rgba(244, 63, 94, 0.80)"
              radius={[3, 0, 0, 3]}
              barSize={18}
              isAnimationActive={false}
            />
            <Bar
              dataKey="upside_impact_usd"
              stackId="t"
              fill="rgba(52, 211, 153, 0.82)"
              radius={[0, 3, 3, 0]}
              barSize={18}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* 5. unit economics ltv / cac multi-line chart */
export function UnitEconomicsChart({
  data,
  businessLines,
  accent,
}: {
  data: Record<string, string | number>[];
  businessLines: string[];
  accent: string;
}) {
  const palette = [accent, '#34D399', '#A1A1AA', '#60A5FA', '#F59E0B'];

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">
          Weighted LTV / CAC by Business Line
        </h3>
        <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
          {businessLines.map((bl, idx) => (
            <span key={bl} className="flex items-center gap-1.5">
              <span
                className="h-0.5 w-3"
                style={{ backgroundColor: palette[idx % palette.length] }}
              />
              {bl}
            </span>
          ))}
        </div>
      </div>

      <div className="h-[340px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis
              dataKey="period"
              axisLine={false}
              tickLine={false}
              minTickGap={22}
              tick={AXIS_TICK}
            />
            <YAxis
              tickFormatter={(v: number) => `${v.toFixed(1)}x`}
              axisLine={false}
              tickLine={false}
              width={54}
              tick={AXIS_TICK}
            />
            <Tooltip
              cursor={{
                stroke: 'rgba(255,255,255,0.35)',
                strokeWidth: 1,
                strokeDasharray: '3 4',
              }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2.5 text-xs backdrop-blur-md">
                    <div className="mb-1 text-[11px] text-zinc-400">{label}</div>
                    {payload.map((item) => (
                      <div
                        key={String(item.name)}
                        className="flex justify-between gap-6 py-0.5"
                      >
                        <span className="text-zinc-400">{item.name}</span>
                        <span className="text-zinc-100">
                          {Number(item.value ?? 0).toFixed(2)}x
                        </span>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {businessLines.map((bl, idx) => (
              <Line
                key={bl}
                type="monotone"
                dataKey={bl}
                stroke={palette[idx % palette.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3.5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
