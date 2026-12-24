import type { ReactNode } from 'react';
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
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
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
    <div className="font-mono-num rounded-lg bg-[#0B0C10]/94 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md">
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-300">{label}</div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-2 w-2 rounded-xs bg-slate-400/70" />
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
            <span className="h-0.5 w-2.5 bg-white" />
            Free Cash Flow
          </span>
          <span className="text-zinc-100">{formatUsdExact(row.fcf_usd)}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-6 border-t border-white/[0.06] pt-1.5 text-[11px]">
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
  headerLeft,
  headerRight,
}: SplitPnlChartProps) {
  const gradId = `marginFill-${syncId}`;

  return (
    <div className="w-full">
      {/* unified chart header: title, inline controls, crisp legend, and actions */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3.5">
          <h3 className="text-sm font-medium tracking-tight text-zinc-100">{title}</h3>
          {headerLeft}
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-[#D4D4D8]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-400/55" />
              Net Revenue
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="accent-transition h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: accent }}
              />
              EBITDA
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-slate-50" />
              Free Cash Flow
            </span>
          </div>
          {headerRight}
        </div>
      </div>

      {/* top panel (~70% height): single usd y-axis with headroom */}
      <div className="h-[330px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            syncId={syncId}
            margin={{ top: 14, right: 16, left: 6, bottom: 2 }}
          >
            <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey={xKey} hide />
            <YAxis
              tickFormatter={(v: number) => formatUsdCompact(v)}
              axisLine={false}
              tickLine={false}
              width={68}
              domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.12)]}
              tick={{
                fill: '#8A8F98',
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
              fill="rgba(148, 163, 184, 0.38)"
              radius={[3, 3, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
            <Bar
              dataKey="ebitda_usd"
              fill={accent}
              fillOpacity={0.9}
              radius={[3, 3, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="fcf_usd"
              stroke="#F8FAFC"
              strokeWidth={2.2}
              dot={{ r: 2.8, fill: '#050507', stroke: '#F8FAFC', strokeWidth: 1.6 }}
              activeDot={{ r: 4.8, fill: '#FFFFFF', stroke: accent, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* bottom panel (~30% height): ebitda margin % synchronized on exact same x-axis */}
      <div className="mt-3 flex items-center justify-between">
        <span className="font-mono-num text-[10px] font-medium tracking-[0.14em] uppercase text-[#94A3B8]">
          EBITDA Margin %
        </span>
      </div>
      <div className="h-[145px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            syncId={syncId}
            margin={{ top: 8, right: 16, left: 6, bottom: 8 }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={`rgba(${glowRgb}, 0.34)`} />
                <stop offset="100%" stopColor={`rgba(${glowRgb}, 0.0)`} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" />
            <XAxis
              dataKey={xKey}
              axisLine={false}
              tickLine={false}
              minTickGap={22}
              tick={{
                fill: '#8A8F98',
                fontSize: 11,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />
            <YAxis
              tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
              axisLine={false}
              tickLine={false}
              width={68}
              domain={['auto', 'auto']}
              tick={{
                fill: '#8A8F98',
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
              strokeWidth={2}
              fill={`url(#${gradId})`}
              dot={false}
              activeDot={{ r: 4, fill: accent, stroke: '#FFFFFF', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
