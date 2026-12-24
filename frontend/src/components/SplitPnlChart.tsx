import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPct, formatUsdCompact, formatUsdExact } from '../lib/format';
import type { StatementRow } from '../lib/types';

interface SplitPnlChartProps {
  data: StatementRow[];
  xKey: 'period' | 'quarter';
  accent: string;
  glowRgb: string;
  syncId: string;
  title: string;
}

interface TooltipPayloadItem {
  payload?: StatementRow;
}

function UnifiedTooltip({
  active,
  payload,
  label,
  accent,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  accent: string;
}) {
  if (!active || !payload?.length || !payload[0].payload) return null;
  const row = payload[0].payload;

  return (
    <div className="font-mono-num rounded-lg bg-[#0B0C10]/92 px-3.5 py-2.5 text-xs backdrop-blur-md">
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-400">{label}</div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-2 w-2 rounded-xs bg-zinc-500/70" />
            Net Revenue
          </span>
          <span className="text-zinc-100">{formatUsdExact(row.net_revenue_usd)}</span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: accent }} />
            EBITDA
          </span>
          <span className="text-zinc-100">{formatUsdExact(row.ebitda_usd)}</span>
        </div>
        <div className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-0.5 w-2 bg-white" />
            Free Cash Flow
          </span>
          <span className="text-zinc-100">{formatUsdExact(row.fcf_usd)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-6 pt-1 text-[11px]">
          <span className="text-zinc-400">EBITDA Margin</span>
          <span style={{ color: accent }}>{formatPct(row.ebitda_margin_pct, 1)}</span>
        </div>
      </div>
    </div>
  );
}

export function SplitPnlChart({
  data,
  xKey,
  accent,
  glowRgb,
  syncId,
  title,
}: SplitPnlChartProps) {
  const gradId = `marginFill-${syncId}`;

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium tracking-tight text-zinc-200">{title}</h3>
        <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-xs bg-zinc-500/55" />
            Net Revenue
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="accent-transition h-2 w-2 rounded-xs"
              style={{ backgroundColor: accent }}
            />
            EBITDA
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 bg-white" />
            Free Cash Flow
          </span>
        </div>
      </div>

      {/* top panel (~70% height): single usd y-axis */}
      <div className="h-[310px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            syncId={syncId}
            margin={{ top: 8, right: 12, left: 6, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="2 4"
            />
            <XAxis
              dataKey={xKey}
              hide
            />
            <YAxis
              tickFormatter={(v: number) => formatUsdCompact(v)}
              axisLine={false}
              tickLine={false}
              width={66}
              tick={{
                fill: 'rgba(161,161,170,0.72)',
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
            <Tooltip
              cursor={{
                stroke: 'rgba(255,255,255,0.35)',
                strokeWidth: 1,
                strokeDasharray: '3 4',
              }}
              content={<UnifiedTooltip accent={accent} />}
            />
            <Bar
              dataKey="net_revenue_usd"
              fill="rgba(161, 161, 170, 0.34)"
              radius={[3, 3, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
            <Bar
              dataKey="ebitda_usd"
              fill={accent}
              fillOpacity={0.86}
              radius={[3, 3, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="fcf_usd"
              stroke="rgba(255,255,255,0.92)"
              strokeWidth={1.9}
              dot={{ r: 2.5, fill: '#050507', stroke: '#ffffff', strokeWidth: 1.5 }}
              activeDot={{ r: 4.5, fill: '#ffffff', stroke: accent, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* bottom panel (~30% height): ebitda margin % synchronized on exact same x-axis */}
      <div className="mt-1 flex items-center justify-between">
        <span className="font-mono-num text-[10px] tracking-[0.14em] uppercase text-zinc-500">
          EBITDA Margin %
        </span>
      </div>
      <div className="h-[130px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            syncId={syncId}
            margin={{ top: 6, right: 12, left: 6, bottom: 4 }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={`rgba(${glowRgb}, 0.32)`} />
                <stop offset="100%" stopColor={`rgba(${glowRgb}, 0.0)`} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="rgba(255,255,255,0.05)"
              strokeDasharray="2 4"
            />
            <XAxis
              dataKey={xKey}
              axisLine={false}
              tickLine={false}
              minTickGap={22}
              tick={{
                fill: 'rgba(161,161,170,0.72)',
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
            <YAxis
              tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
              axisLine={false}
              tickLine={false}
              width={66}
              domain={['auto', 'auto']}
              tick={{
                fill: 'rgba(161,161,170,0.72)',
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
            <Tooltip
              cursor={{
                stroke: 'rgba(255,255,255,0.35)',
                strokeWidth: 1,
                strokeDasharray: '3 4',
              }}
              content={() => null}
            />
            <Area
              type="monotone"
              dataKey="ebitda_margin_pct"
              stroke={accent}
              strokeWidth={1.8}
              fill={`url(#${gradId})`}
              dot={false}
              activeDot={{ r: 3.5, fill: accent, stroke: '#ffffff', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
