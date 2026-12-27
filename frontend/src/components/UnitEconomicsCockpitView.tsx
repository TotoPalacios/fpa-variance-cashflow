import { Download } from 'lucide-react';
import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadCsv, formatPct, formatUsdExact } from '../lib/format';
import type { RegionTheme } from '../lib/regions';
import type { UnitEconomicsResponse } from '../lib/types';
import {
  CockpitKpiCard,
  CockpitThreeZoneShell,
  formatAxisMonth,
  formatMonthLabel,
  shortSegmentName,
  SparklineArea,
} from './CockpitThreeZoneShell';

interface UnitEconomicsCockpitViewProps {
  theme: RegionTheme;
  unitData: UnitEconomicsResponse;
  selectedBusinessLines: string[];
  activePreset: string;
  localEntitiesCount: number;
}

const LINE_COLORS = ['#5BB5D5', '#46C993', '#E25D52'];

interface MonthlyWeightedSeries {
  users: number[];
  ltvCac: number[];
  arpu: number[];
  takeRate: number[];
  churn: number[];
}

function UnitTrendTooltip({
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
      <div className="mb-1.5 text-[11px] font-medium tracking-wider text-zinc-200">
        {formatMonthLabel(label)}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-[#9AA3B2]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {shortSegmentName(entry.name ?? '')}
            </span>
            <span className="text-[#F4F6F9]">{Number(entry.value ?? 0).toFixed(2)}x</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function UnitEconomicsCockpitView({
  theme,
  unitData,
  selectedBusinessLines,
  activePreset,
  localEntitiesCount,
}: UnitEconomicsCockpitViewProps) {
  const kpis = unitData.kpis;
  const trendData = unitData.ltv_cac_trend ?? [];
  const lastIdx = Math.max(trendData.length - 1, 0);

  // compute monthly active-user-weighted sparkline series directly from unit rows
  const sparklines = useMemo<MonthlyWeightedSeries>(() => {
    const byPeriod = new Map<
      string,
      { users: number; ltvCacW: number; arpuW: number; takeW: number; churnW: number }
    >();

    for (const r of unitData.rows ?? []) {
      const period = String(r.period ?? '');
      if (!period) continue;
      const users = Number(r.a_active_users ?? r.active_users ?? 0);
      const bucket = byPeriod.get(period) ?? {
        users: 0,
        ltvCacW: 0,
        arpuW: 0,
        takeW: 0,
        churnW: 0,
      };
      bucket.users += users;
      bucket.ltvCacW += Number(r.a_ltv_to_cac ?? r.actual_ltv_to_cac ?? 0) * users;
      bucket.arpuW += Number(r.a_arpu_usd ?? r.actual_arpu_usd ?? 0) * users;
      bucket.takeW += Number(r.a_take_rate ?? r.actual_take_rate ?? 0) * users;
      bucket.churnW += Number(r.a_churn_rate ?? r.actual_churn_rate ?? 0) * users;
      byPeriod.set(period, bucket);
    }

    const sortedKeys = Array.from(byPeriod.keys()).sort();
    const users: number[] = [];
    const ltvCac: number[] = [];
    const arpu: number[] = [];
    const takeRate: number[] = [];
    const churn: number[] = [];

    for (const k of sortedKeys) {
      const b = byPeriod.get(k);
      if (!b) continue;
      const denom = Math.max(b.users, 1e-6);
      users.push(b.users);
      ltvCac.push(b.ltvCacW / denom);
      arpu.push(b.arpuW / denom);
      takeRate.push(b.takeW / denom);
      churn.push(b.churnW / denom);
    }

    return { users, ltvCac, arpu, takeRate, churn };
  }, [unitData.rows]);

  // aggregate window average snapshot per business line for lower panel bars
  const lineSnapshots = useMemo(() => {
    const grouped = new Map<
      string,
      {
        users: number;
        arpuW: number;
        takeW: number;
        churnW: number;
        ltvCacW: number;
      }
    >();

    for (const row of unitData.segment_summary ?? []) {
      const users = row.avg_active_users;
      const cur = grouped.get(row.business_line) ?? {
        users: 0,
        arpuW: 0,
        takeW: 0,
        churnW: 0,
        ltvCacW: 0,
      };
      cur.users += users;
      cur.arpuW += row.actual_arpu_usd * users;
      cur.takeW += row.actual_take_rate * users;
      cur.churnW += row.actual_churn_rate * users;
      cur.ltvCacW += row.actual_ltv_to_cac * users;
      grouped.set(row.business_line, cur);
    }

    return Array.from(grouped.entries()).map(([line, v], idx) => {
      const denom = Math.max(v.users, 1e-6);
      return {
        businessLine: line,
        color: LINE_COLORS[idx % LINE_COLORS.length],
        arpu: v.arpuW / denom,
        takeRate: v.takeW / denom,
        churn: v.churnW / denom,
        ltvCac: v.ltvCacW / denom,
      };
    });
  }, [unitData.segment_summary]);

  const maxLtvCac = Math.max(...lineSnapshots.map((s) => s.ltvCac), 1);

  return (
    <CockpitThreeZoneShell
      theme={theme}
      activePreset={activePreset}
      localEntitiesCount={localEntitiesCount}
      leftColumn={
        <>
          <CockpitKpiCard
            label="Active Users"
            value={
              kpis
                ? kpis.active_users.toLocaleString('en-US', { maximumFractionDigits: 0 })
                : '...'
            }
            subtitle={`Latest (${unitData.latest_period ?? ''})`}
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={sparklines.users} color="#5BB5D5" id="ue-users" />}
          />
          <CockpitKpiCard
            label="Weighted LTV / CAC"
            value={kpis ? `${kpis.weighted_ltv_to_cac.toFixed(2)}x` : '...'}
            subtitle="Unit payback ratio"
            subtitleColor="#46C993"
            visual={<SparklineArea values={sparklines.ltvCac} color="#46C993" id="ue-ltvcac" />}
          />
          <CockpitKpiCard
            label="Weighted ARPU"
            value={kpis ? `$${kpis.weighted_arpu_usd.toFixed(2)}` : '...'}
            subtitle="Monthly revenue / user"
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={sparklines.arpu} color="#6DA7C2" id="ue-arpu" />}
          />
          <CockpitKpiCard
            label="Weighted Take Rate"
            value={kpis ? formatPct(kpis.weighted_take_rate, 2) : '...'}
            subtitle="Blended monetization"
            subtitleColor="#9AA3B2"
            visual={<SparklineArea values={sparklines.takeRate} color="#8A99A8" id="ue-take" />}
          />
          <CockpitKpiCard
            label="Weighted Churn"
            value={kpis ? formatPct(kpis.weighted_churn_rate, 2) : '...'}
            subtitle="Monthly attrition rate"
            subtitleColor="#E05A5A"
            visual={<SparklineArea values={sparklines.churn} color="#E25D52" id="ue-churn" />}
          />
        </>
      }
      centerColumn={
        <>
          {/* upper panel (~60% height): glowing ltv/cac spline lines by business line */}
          <div className="cockpit-card flex min-h-[320px] flex-[60] flex-col px-5 pt-4 pb-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Weighted LTV / CAC by Business Line
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <div className="font-mono-num hidden items-center gap-3 text-[10.5px] text-[#9AA3B2] xl:flex">
                  {selectedBusinessLines.map((line, idx) => (
                    <span key={line} className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                      />
                      {shortSegmentName(line)}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv(unitData.rows ?? [], 'driver_kpis.csv')}
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] text-zinc-200"
                >
                  <Download className="h-3 w-3" />
                  Driver KPIs CSV
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 20, right: 36, left: 0, bottom: 2 }}>
                  <defs>
                    <filter id="ueLineGlow" x="-10%" y="-25%" width="120%" height="150%">
                      <feGaussianBlur stdDeviation="2.4" result="blur" />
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
                    padding={{ right: 8 }}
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
                    width={46}
                    tickFormatter={(v: number) => `${v.toFixed(1)}x`}
                    domain={['auto', 'auto']}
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
                    content={<UnitTrendTooltip />}
                  />
                  {selectedBusinessLines.map((line, idx) => {
                    const color = LINE_COLORS[idx % LINE_COLORS.length];
                    return (
                      <Line
                        key={line}
                        type="monotone"
                        dataKey={line}
                        name={line}
                        stroke={color}
                        strokeWidth={2.2}
                        filter="url(#ueLineGlow)"
                        isAnimationActive={false}
                        dot={(props) => {
                          if (props.index !== lastIdx) {
                            return <g key={`ue-d-${line}-${props.index}`} />;
                          }
                          return (
                            <g key={`ue-last-${line}-${props.index}`}>
                              <circle cx={props.cx} cy={props.cy} r={6} fill={`${color}55`} />
                              <circle cx={props.cx} cy={props.cy} r={3} fill={color} />
                            </g>
                          );
                        }}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* lower panel (~40% height): business line efficiency snapshot */}
          <div className="cockpit-card flex min-h-[200px] flex-[40] flex-col justify-between px-5 py-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#E2E8F0]">
                Business Line Efficiency Snapshot
              </h3>
              <span className="font-mono-num text-[10px] tracking-[0.08em] uppercase text-[#8B95A5]">
                Window Average
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-center gap-3.5">
              {lineSnapshots.length === 0 ? (
                <div className="text-[11px] text-[#7B8494]">No business line data</div>
              ) : (
                lineSnapshots.map((snap) => {
                  const pct = Math.max(Math.round((snap.ltvCac / maxLtvCac) * 100), 8);
                  return (
                    <div key={snap.businessLine} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-medium text-[#F4F6F9]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: snap.color }}
                          />
                          {snap.businessLine}
                        </span>
                        <div className="font-mono-num flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[#CBD5E1]">
                            ARPU ${snap.arpu.toFixed(2)}
                          </span>
                          <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[#CBD5E1]">
                            Take {formatPct(snap.takeRate, 2)}
                          </span>
                          <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[#E05A5A]">
                            Churn {formatPct(snap.churn, 2)}
                          </span>
                          <span
                            className="rounded-md border px-2 py-0.5 font-semibold"
                            style={{
                              borderColor: `${snap.color}44`,
                              backgroundColor: `${snap.color}18`,
                              color: snap.color,
                            }}
                          >
                            {snap.ltvCac.toFixed(2)}x
                          </span>
                        </div>
                      </div>
                      <div className="h-[7px] w-full overflow-hidden rounded-full bg-white/[0.05]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: snap.color,
                            boxShadow: `0 0 10px ${snap.color}55`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      }
      belowFold={
        <>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h4 className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#9AA3B2]">
              Segment Unit Economics (Window Average)
            </h4>
            <button
              type="button"
              onClick={() => downloadCsv(unitData.rows ?? [], 'driver_kpis.csv')}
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
                  <th className="py-2.5 pr-3 text-left">Business Line</th>
                  <th className="px-2 py-2.5 text-left">Region</th>
                  <th className="px-2 py-2.5">Users</th>
                  <th className="px-2 py-2.5">ARPU</th>
                  <th className="px-2 py-2.5">Take Rate</th>
                  <th className="px-2 py-2.5">Churn</th>
                  <th className="px-2 py-2.5">CAC</th>
                  <th className="px-2 py-2.5">LTV Proxy</th>
                  <th className="py-2.5 pl-2">LTV / CAC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                {(unitData.segment_summary ?? []).map((row) => (
                  <tr
                    key={`${row.business_line}-${row.currency}`}
                    className="transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="py-2 pr-3 text-left text-[#F4F6F9]">{row.business_line}</td>
                    <td className="px-2 py-2 text-left text-[#9AA3B2]">
                      {row.region} ({row.currency})
                    </td>
                    <td className="px-2 py-2">
                      {row.avg_active_users.toLocaleString('en-US', {
                        maximumFractionDigits: 0,
                      })}
                    </td>
                    <td className="px-2 py-2">${row.actual_arpu_usd.toFixed(2)}</td>
                    <td className="px-2 py-2">{formatPct(row.actual_take_rate, 2)}</td>
                    <td className="px-2 py-2">{formatPct(row.actual_churn_rate, 2)}</td>
                    <td className="px-2 py-2">{formatUsdExact(row.actual_cac_usd)}</td>
                    <td className="px-2 py-2">{formatUsdExact(row.actual_ltv_proxy_usd)}</td>
                    <td className="py-2 pl-2 font-semibold text-[#46C993]">
                      {row.actual_ltv_to_cac.toFixed(2)}x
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
