import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  Download,
  Layers,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MonteCarloFanChart,
  ScenarioComparisonChart,
  TornadoChart,
  UnitEconomicsChart,
  WaterfallChart,
} from './components/CockpitCharts';
import { CockpitStageLayout } from './components/CockpitStageLayout';
import { HeroShowcase } from './components/HeroShowcase';
import { LiquidKpiCard } from './components/LiquidKpiCard';
import { SplitPnlChart } from './components/SplitPnlChart';
import { TuneModelDrawer } from './components/TuneModelDrawer';
import {
  fetchExecutive,
  fetchMetadata,
  fetchUnitEconomics,
  fetchVariance,
  postForecast,
  postMonteCarlo,
} from './lib/api';
import {
  downloadCsv,
  formatPct,
  formatSci,
  formatSignedPct,
  formatUsdCompact,
  formatUsdExact,
  formatUsdSignedCompact,
} from './lib/format';
import { regionShortLabel, resolveActiveTheme } from './lib/regions';
import type {
  ExecutiveResponse,
  ForecastAssumptions,
  ForecastResponse,
  MetadataResponse,
  MonteCarloResponse,
  UnitEconomicsResponse,
  VarianceResponse,
} from './lib/types';

type TabKey = 'executive' | 'variance' | 'forecast' | 'monte-carlo' | 'unit-economics';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'executive', label: 'Executive & GAAP' },
  { key: 'variance', label: 'PVM+FX Bridge' },
  { key: 'forecast', label: 'Forecast & Scenarios' },
  { key: 'monte-carlo', label: 'Monte Carlo & Tornado' },
  { key: 'unit-economics', label: 'Unit Economics' },
];

const DEFAULT_ASSUMPTIONS: ForecastAssumptions = {
  horizon_months: 18,
  take_rate_bps_delta: 0,
  churn_bps_delta: 0,
  cac_pct_delta: 0,
  dso_days_delta: 0,
  dpo_days_delta: 0,
  fx_shock_pct: 0,
  volume_growth_annual: 0.18,
  cogs_bps_delta: 0,
  opex_growth_annual: 0.1,
};

function EmptyFilterState({
  message,
  onReset,
}: {
  message?: string;
  onReset: () => void;
}) {
  return (
    <div className="liquid-glass mx-auto my-12 max-w-lg rounded-2xl px-8 py-10 text-center">
      <div className="font-mono-num text-xs tracking-[0.16em] uppercase text-zinc-500">
        NO MATCHING DATA
      </div>
      <p className="mt-3 text-sm text-zinc-300">
        {message ?? 'Select at least one business line, region, and valid period window.'}
      </p>
      <button
        type="button"
        onClick={onReset}
        className="cockpit-pill mt-5 inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs text-zinc-100"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Reset Filters
      </button>
    </div>
  );
}

export default function App() {
  const reducedMotion = Boolean(useReducedMotion());

  const [meta, setMeta] = useState<MetadataResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // active cockpit navigation and controls
  const [activeTab, setActiveTab] = useState<TabKey>('executive');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reconOpen, setReconOpen] = useState(false);
  const [blMenuOpen, setBlMenuOpen] = useState(false);
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [multiRegionOpen, setMultiRegionOpen] = useState(false);

  // filter state
  const [startPeriod, setStartPeriod] = useState<string>('');
  const [endPeriod, setEndPeriod] = useState<string>('');
  const [selectedBusinessLines, setSelectedBusinessLines] = useState<string[]>([]);
  const [selectedCurrencies, setSelectedCurrencies] = useState<string[]>([]);

  // forecast and simulation state
  const [activePreset, setActivePreset] = useState<string>('Base');
  const [assumptions, setAssumptions] = useState<ForecastAssumptions>(DEFAULT_ASSUMPTIONS);
  const [mcPaths, setMcPaths] = useState<number>(5000);
  const [mcSeed, setMcSeed] = useState<number>(42);

  // tab-specific toggles
  const [execCadence, setExecCadence] = useState<'monthly' | 'quarterly'>('monthly');
  const [varianceMetric, setVarianceMetric] = useState<'revenue' | 'gross_profit'>('revenue');
  const [mcMetric, setMcMetric] = useState<'cash' | 'fcf' | 'ebitda' | 'rev'>('cash');
  const [tornadoTarget, setTornadoTarget] = useState<'fcf' | 'ebitda'>('fcf');

  // api responses
  const [heroForecast, setHeroForecast] = useState<ForecastResponse | null>(null);
  const [execData, setExecData] = useState<ExecutiveResponse | null>(null);
  const [varianceData, setVarianceData] = useState<VarianceResponse | null>(null);
  const [forecastData, setForecastData] = useState<ForecastResponse | null>(null);
  const [mcData, setMcData] = useState<MonteCarloResponse | null>(null);
  const [unitData, setUnitData] = useState<UnitEconomicsResponse | null>(null);

  const filterBarRef = useRef<HTMLDivElement | null>(null);

  // close open popovers on outside click
  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(event.target as Node)) {
        setBlMenuOpen(false);
        setPeriodMenuOpen(false);
        setMultiRegionOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // bootstrap metadata and initial base forecast for hero
  useEffect(() => {
    let active = true;
    fetchMetadata()
      .then((m) => {
        if (!active) return;
        setMeta(m);
        setStartPeriod(m.periods[0] ?? '');
        setEndPeriod(m.periods[m.periods.length - 1] ?? '');
        setSelectedBusinessLines(m.business_lines);
        setSelectedCurrencies(m.regions.map((r) => r.currency));
        setAssumptions(m.default_assumptions);
        setMcPaths(m.mc_defaults.n_paths);
        setMcSeed(m.mc_defaults.seed);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'failed to load metadata');
      });
    return () => {
      active = false;
    };
  }, []);

  const allRegions = useMemo(() => meta?.regions ?? [], [meta]);
  const allCurrencies = useMemo(() => allRegions.map((r) => r.currency), [allRegions]);
  const allBusinessLines = useMemo(() => meta?.business_lines ?? [], [meta]);

  const theme = useMemo(
    () => resolveActiveTheme(selectedCurrencies, allRegions),
    [selectedCurrencies, allRegions],
  );

  // sync css custom properties for smooth global accent transitions
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-deep', theme.accentDeep);
    root.style.setProperty('--glow-rgb', theme.glowRgb);
  }, [theme]);

  // live base forecast for hero showcase (updates when region selection changes)
  useEffect(() => {
    if (!meta) return;
    let active = true;
    const ccys = selectedCurrencies.length ? selectedCurrencies : allCurrencies;
    postForecast({
      business_lines: allBusinessLines,
      currencies: ccys,
      preset: 'Base',
    })
      .then((res) => {
        if (active) setHeroForecast(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meta, selectedCurrencies, allCurrencies, allBusinessLines]);

  // fetch executive data
  useEffect(() => {
    if (!meta || !startPeriod || !endPeriod) return;
    let active = true;
    fetchExecutive({
      startPeriod,
      endPeriod,
      businessLines: selectedBusinessLines,
      currencies: selectedCurrencies,
    })
      .then((res) => {
        if (active) setExecData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meta, startPeriod, endPeriod, selectedBusinessLines, selectedCurrencies]);

  // fetch variance bridge
  useEffect(() => {
    if (!meta || !startPeriod || !endPeriod) return;
    let active = true;
    fetchVariance({
      startPeriod,
      endPeriod,
      businessLines: selectedBusinessLines,
      currencies: selectedCurrencies,
      metric: varianceMetric,
    })
      .then((res) => {
        if (active) setVarianceData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meta, startPeriod, endPeriod, selectedBusinessLines, selectedCurrencies, varianceMetric]);

  // fetch forecast & scenario comparison
  useEffect(() => {
    if (!meta) return;
    let active = true;
    postForecast({
      business_lines: selectedBusinessLines,
      currencies: selectedCurrencies,
      assumptions,
    })
      .then((res) => {
        if (active) setForecastData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meta, selectedBusinessLines, selectedCurrencies, assumptions]);

  // fetch monte carlo + tornado when tab is active or settings change
  useEffect(() => {
    if (!meta || activeTab !== 'monte-carlo') return;
    let active = true;
    const timer = window.setTimeout(() => {
      postMonteCarlo({
        business_lines: selectedBusinessLines,
        currencies: selectedCurrencies,
        assumptions,
        n_paths: mcPaths,
        seed: mcSeed,
        tornado_target: tornadoTarget,
      })
        .then((res) => {
          if (active) setMcData(res);
        })
        .catch(() => {});
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    meta,
    activeTab,
    selectedBusinessLines,
    selectedCurrencies,
    assumptions,
    mcPaths,
    mcSeed,
    tornadoTarget,
  ]);

  // fetch unit economics
  useEffect(() => {
    if (!meta || !startPeriod || !endPeriod || activeTab !== 'unit-economics') return;
    let active = true;
    fetchUnitEconomics({
      startPeriod,
      endPeriod,
      businessLines: selectedBusinessLines,
      currencies: selectedCurrencies,
    })
      .then((res) => {
        if (active) setUnitData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [meta, activeTab, startPeriod, endPeriod, selectedBusinessLines, selectedCurrencies]);

  const handleSelectPreset = useCallback(
    (name: string) => {
      if (!meta?.scenario_presets[name]) return;
      setActivePreset(name);
      setAssumptions({ ...meta.scenario_presets[name] });
    },
    [meta],
  );

  const handleResetAll = useCallback(() => {
    if (!meta) return;
    setStartPeriod(meta.periods[0] ?? '');
    setEndPeriod(meta.periods[meta.periods.length - 1] ?? '');
    setSelectedBusinessLines(meta.business_lines);
    setSelectedCurrencies(meta.regions.map((r) => r.currency));
    setActivePreset('Base');
    setAssumptions(meta.default_assumptions);
    setMcPaths(meta.mc_defaults.n_paths);
    setMcSeed(meta.mc_defaults.seed);
  }, [meta]);

  const handleJumpToTab = useCallback(
    (tab: 'executive' | 'variance' | 'forecast' | 'monte-carlo') => {
      setActiveTab(tab);
      document.getElementById('cockpit')?.scrollIntoView({ behavior: 'smooth' });
    },
    [],
  );

  const toggleBusinessLine = (bl: string) => {
    setSelectedBusinessLines((prev) =>
      prev.includes(bl) ? prev.filter((item) => item !== bl) : [...prev, bl],
    );
  };

  const toggleCurrencySubset = (ccy: string) => {
    setSelectedCurrencies((prev) =>
      prev.includes(ccy) ? prev.filter((item) => item !== ccy) : [...prev, ccy],
    );
  };

  const isAllRegionsSelected =
    allCurrencies.length > 0 && selectedCurrencies.length === allCurrencies.length;

  const gaapPassed =
    (execData?.reconciliation?.passed ?? true) &&
    (varianceData?.reconciliation?.passed ?? true) &&
    (forecastData?.reconciliation?.passed ?? true) &&
    (meta?.warehouse_audit.passed ?? true);

  const maxLiveResidual = Math.max(
    execData?.reconciliation?.max_residual ?? 0,
    varianceData?.reconciliation?.max_residual ?? 0,
    forecastData?.reconciliation?.max_residual ?? 0,
  );

  return (
    <div id="top" className="relative min-h-screen bg-[#050507] text-zinc-100">
      {loadError && (
        <div className="relative z-50 bg-rose-950/80 px-6 py-3 text-center text-xs text-rose-200">
          Could not connect to FP&amp;A API: {loadError}. Start the backend with{' '}
          <code className="font-mono-num">uvicorn api:app --reload</code>.
        </div>
      )}

      {/* section 1: full-viewport hero showcase */}
      <HeroShowcase
        theme={theme}
        regions={allRegions}
        selectedCurrencies={selectedCurrencies}
        onSelectAllRegions={() => setSelectedCurrencies(allCurrencies)}
        onSelectSingleCurrency={(ccy) => setSelectedCurrencies([ccy])}
        baseForecast={heroForecast}
        gaapPassed={gaapPassed}
        gaapResidual={maxLiveResidual}
        onJumpToTab={handleJumpToTab}
      />

      {/* section 2: full-width interactive financial cockpit over pure obsidian */}
      <section
        id="cockpit"
        className="relative z-10 min-h-screen bg-[#050507] pb-24"
      >
        {/* compact sticky translucent top bar */}
        <div className="sticky top-0 z-30 border-b border-white/[0.05] bg-[#0A0A0E]/74 backdrop-blur-2xl">
          <div className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6 lg:px-8">
            {/* 5 cockpit tabs */}
            <nav className="flex items-center gap-1 overflow-x-auto sm:gap-2">
              {TABS.map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`relative cursor-pointer whitespace-nowrap px-3 py-2 text-xs font-medium transition-colors ${
                      isActive ? 'text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {t.label}
                    {isActive && (
                      <motion.span
                        layoutId="activeTabUnderline"
                        className="accent-transition absolute right-2 bottom-0 left-2 h-[2px] rounded-full"
                        style={{ backgroundColor: theme.accent }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* right controls: gaap verified pill + tune model trigger */}
            <div className="relative flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setReconOpen((v) => !v)}
                className="font-mono-num cockpit-pill inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] text-zinc-200"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    gaapPassed ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                />
                <span>
                  {gaapPassed ? 'GAAP Verified' : 'Check Failed'} {formatSci(maxLiveResidual)}
                </span>
                <ChevronDown className="h-3 w-3 text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-100"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" style={{ color: theme.accent }} />
                <span>Tune Model</span>
              </button>

              {/* expandable reconciliation residuals popover */}
              <AnimatePresence>
                {reconOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.18 }}
                    className="font-mono-num absolute top-11 right-0 z-40 w-80 rounded-xl bg-[#0B0C11]/95 p-4 text-[11px] backdrop-blur-2xl"
                  >
                    <div className="mb-2.5 flex items-center justify-between text-zinc-300">
                      <span>LIVE RECONCILIATION AUDIT</span>
                      <span className={gaapPassed ? 'text-emerald-400' : 'text-rose-400'}>
                        tol 1.00e-06
                      </span>
                    </div>
                    <div className="space-y-1.5 text-zinc-400">
                      <div className="flex justify-between">
                        <span>Monthly GAAP Max</span>
                        <span className="text-zinc-100">
                          {formatSci(execData?.reconciliation?.monthly.max_residual ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Quarterly GAAP Max</span>
                        <span className="text-zinc-100">
                          {formatSci(execData?.reconciliation?.quarterly.max_residual ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>PVM + FX Bridge Max</span>
                        <span className="text-zinc-100">
                          {formatSci(varianceData?.reconciliation?.max_residual ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Forecast GAAP Max</span>
                        <span className="text-zinc-100">
                          {formatSci(forecastData?.reconciliation?.max_residual ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-white/[0.06]">
                        <span>DuckDB NaN / Inf</span>
                        <span className="text-emerald-400">
                          {meta?.warehouse_audit.total_nan_inf ?? 0} across{' '}
                          {Object.keys(meta?.warehouse_audit.views ?? {}).length} views
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* slim quiet filter row */}
          <div
            ref={filterBarRef}
            className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-white/[0.04] px-5 py-2.5 sm:px-6 lg:px-8"
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* period window pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setPeriodMenuOpen((v) => !v);
                    setBlMenuOpen(false);
                    setMultiRegionOpen(false);
                  }}
                  className="font-mono-num cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] text-zinc-300"
                >
                  <span>
                    {startPeriod && endPeriod ? `${startPeriod} -> ${endPeriod}` : 'Period'}
                  </span>
                  <ChevronDown className="h-3 w-3 text-zinc-500" />
                </button>
                {periodMenuOpen && meta && (
                  <div className="absolute top-9 left-0 z-40 w-64 rounded-xl bg-[#0B0C11]/96 p-3.5 text-xs backdrop-blur-2xl">
                    <div className="mb-2 text-[10px] tracking-[0.12em] uppercase text-zinc-500">
                      Historical Period Window
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[10px] text-zinc-400">Start</label>
                        <select
                          value={startPeriod}
                          onChange={(e) => {
                            const next = e.target.value;
                            setStartPeriod(next);
                            if (next > endPeriod) setEndPeriod(next);
                          }}
                          className="font-mono-num cockpit-pill w-full rounded-md px-2 py-1 text-[11px] text-zinc-100"
                        >
                          {meta.periods.map((p) => (
                            <option key={p} value={p} className="bg-[#0B0C11]">
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] text-zinc-400">End</label>
                        <select
                          value={endPeriod}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEndPeriod(next);
                            if (next < startPeriod) setStartPeriod(next);
                          }}
                          className="font-mono-num cockpit-pill w-full rounded-md px-2 py-1 text-[11px] text-zinc-100"
                        >
                          {meta.periods.map((p) => (
                            <option key={p} value={p} className="bg-[#0B0C11]">
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* business lines multiselect pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setBlMenuOpen((v) => !v);
                    setPeriodMenuOpen(false);
                    setMultiRegionOpen(false);
                  }}
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] text-zinc-300"
                >
                  <span>
                    {selectedBusinessLines.length === allBusinessLines.length
                      ? 'All Lines'
                      : `${selectedBusinessLines.length}/${allBusinessLines.length} Lines`}
                  </span>
                  <ChevronDown className="h-3 w-3 text-zinc-500" />
                </button>
                {blMenuOpen && (
                  <div className="absolute top-9 left-0 z-40 w-56 rounded-xl bg-[#0B0C11]/96 p-3 text-xs backdrop-blur-2xl">
                    <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                      <span>Business Lines</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedBusinessLines(allBusinessLines)}
                          className="cursor-pointer text-zinc-300 hover:text-white"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedBusinessLines([])}
                          className="cursor-pointer text-zinc-500 hover:text-zinc-300"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {allBusinessLines.map((bl) => {
                        const checked = selectedBusinessLines.includes(bl);
                        return (
                          <button
                            key={bl}
                            type="button"
                            onClick={() => toggleBusinessLine(bl)}
                            className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
                          >
                            <span>{bl}</span>
                            {checked && (
                              <Check className="h-3.5 w-3.5" style={{ color: theme.accent }} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* one-click region switcher pills (All | US | ARG | BR | MEX) + multi-select */}
              <div className="cockpit-pill flex items-center gap-0.5 rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCurrencies(allCurrencies)}
                  className={`font-mono-num cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    isAllRegionsSelected
                      ? 'bg-white/[0.14] font-medium text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  All
                </button>
                {allRegions.map((opt) => {
                  const isSingle =
                    selectedCurrencies.length === 1 && selectedCurrencies[0] === opt.currency;
                  return (
                    <button
                      key={opt.currency}
                      type="button"
                      onClick={() => setSelectedCurrencies([opt.currency])}
                      className={`font-mono-num cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                        isSingle
                          ? 'font-medium'
                          : 'text-zinc-400 hover:text-zinc-100'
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
                <div className="relative">
                  <button
                    type="button"
                    title="Custom multi-region subset"
                    onClick={() => {
                      setMultiRegionOpen((v) => !v);
                      setBlMenuOpen(false);
                      setPeriodMenuOpen(false);
                    }}
                    className={`cursor-pointer rounded-full p-1 text-zinc-400 hover:text-zinc-100 ${
                      !isAllRegionsSelected && selectedCurrencies.length > 1
                        ? 'text-zinc-100'
                        : ''
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                  </button>
                  {multiRegionOpen && (
                    <div className="absolute top-8 left-0 z-40 w-52 rounded-xl bg-[#0B0C11]/96 p-3 text-xs backdrop-blur-2xl">
                      <div className="mb-2 text-[10px] tracking-[0.12em] uppercase text-zinc-500">
                        Multi-Region Subset
                      </div>
                      {allRegions.map((opt) => {
                        const checked = selectedCurrencies.includes(opt.currency);
                        return (
                          <button
                            key={opt.currency}
                            type="button"
                            onClick={() => toggleCurrencySubset(opt.currency)}
                            className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/[0.06]"
                          >
                            <span>
                              {opt.region} ({opt.currency})
                            </span>
                            {checked && (
                              <Check className="h-3.5 w-3.5" style={{ color: theme.accent }} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* base / upside / downside segmented switch in crisp neutral frosted glass */}
              <div className="cockpit-pill flex items-center gap-0.5 rounded-full p-0.5">
                {(['Base', 'Upside', 'Downside'] as const).map((preset) => {
                  const isActive = activePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                        isActive
                          ? 'bg-white/[0.13] font-medium text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              {/* quiet reset icon */}
              <button
                type="button"
                onClick={handleResetAll}
                title="Reset all filters and model assumptions"
                aria-label="Reset all filters and model assumptions"
                className="cockpit-pill cursor-pointer rounded-full p-1.5 text-zinc-400 hover:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* right-aligned animated monospace coordinate telemetry readout */}
            <div className="font-mono-num relative h-5 overflow-hidden text-[11px] tracking-wider text-zinc-400">
              <AnimatePresence mode="wait">
                <motion.div
                  key={theme.telemetry}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center gap-2"
                >
                  <span
                    className="accent-transition h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: theme.accent }}
                  />
                  <span>{theme.telemetry}</span>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* cockpit main content: 2-column top stage + full-width bottom chart stage */}
        <div className="w-full">
          {/* tab 1: executive kpis & gaap statements */}
          {activeTab === 'executive' &&
            (execData?.empty ? (
              <EmptyFilterState message={execData.message} onReset={handleResetAll} />
            ) : (
              <CockpitStageLayout
                theme={theme}
                kpiContent={
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-6">
                    <LiquidKpiCard
                      featured
                      className="sm:col-span-3"
                      label="Net Revenue (USD)"
                      value={execData?.kpis ? formatUsdCompact(execData.kpis.net_revenue_usd) : '...'}
                      delta={
                        execData?.kpis
                          ? `${formatSignedPct(execData.kpis.revenue_variance_pct)} vs Budget`
                          : undefined
                      }
                      deltaTone={
                        execData?.kpis && execData.kpis.revenue_variance_pct >= 0
                          ? 'positive'
                          : 'negative'
                      }
                    />
                    <LiquidKpiCard
                      featured
                      className="sm:col-span-3"
                      label="EBITDA"
                      value={execData?.kpis ? formatUsdCompact(execData.kpis.ebitda_usd) : '...'}
                      delta={
                        execData?.kpis
                          ? `${formatPct(execData.kpis.ebitda_margin_pct)} Margin`
                          : undefined
                      }
                      deltaTone="positive"
                    />
                    <LiquidKpiCard
                      className="sm:col-span-2"
                      label="Gross Profit"
                      value={
                        execData?.kpis ? formatUsdCompact(execData.kpis.gross_profit_usd) : '...'
                      }
                      delta={
                        execData?.kpis
                          ? `${formatPct(execData.kpis.gross_margin_pct)} GM`
                          : undefined
                      }
                      deltaTone="neutral"
                    />
                    <LiquidKpiCard
                      className="sm:col-span-2"
                      label="Free Cash Flow"
                      value={execData?.kpis ? formatUsdCompact(execData.kpis.fcf_usd) : '...'}
                      delta={
                        execData?.kpis
                          ? `${formatPct(execData.kpis.cash_conversion_ratio, 0)} FCF/EBITDA`
                          : undefined
                      }
                      deltaTone="neutral"
                    />
                    <LiquidKpiCard
                      className="sm:col-span-2"
                      label="Ending Cash"
                      value={execData?.kpis ? formatUsdCompact(execData.kpis.ending_cash_usd) : '...'}
                      sublabel="GAAP roll-forward"
                    />
                  </div>
                }
              >
                <div className="space-y-10">
                  {/* cadence toggle + synchronized split p&l chart */}
                  <SplitPnlChart
                    data={
                      execCadence === 'monthly'
                        ? (execData?.monthly_statements ?? [])
                        : (execData?.quarterly_statements ?? [])
                    }
                    xKey={execCadence === 'monthly' ? 'period' : 'quarter'}
                    accent={theme.accent}
                    glowRgb={theme.glowRgb}
                    syncId="exec-split"
                    title={`${execCadence === 'monthly' ? 'Monthly' : 'Quarterly'} Consolidated P&L & Cash Flow (USD)`}
                    headerLeft={
                      <div className="cockpit-pill inline-flex rounded-full p-0.5">
                        {(['monthly', 'quarterly'] as const).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setExecCadence(c)}
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] capitalize transition-colors ${
                              execCadence === c
                                ? 'bg-white/[0.13] font-medium text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    }
                    headerRight={
                      <button
                        type="button"
                        onClick={() => {
                          const rows =
                            execCadence === 'monthly'
                              ? (execData?.monthly_statements ?? [])
                              : (execData?.quarterly_statements ?? []);
                          downloadCsv(rows, `gaap_statement_${execCadence}.csv`);
                        }}
                        className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-200"
                      >
                        <Download className="h-3 w-3" />
                        Export CSV
                      </button>
                    }
                  />

                  {/* statement table */}
                  <div className="overflow-x-auto">
                    <table className="font-mono-num w-full text-right text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[10px] tracking-[0.12em] uppercase text-zinc-500">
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
                          ? (execData?.monthly_statements ?? [])
                          : (execData?.quarterly_statements ?? [])
                        ).map((row) => (
                          <tr
                            key={row.period ?? row.quarter}
                            className="transition-colors hover:bg-white/[0.025]"
                          >
                            <td className="py-2 pr-4 text-left text-zinc-200">
                              {row.period ?? row.quarter}
                            </td>
                            <td className="px-3 py-2">{formatUsdCompact(row.net_revenue_usd)}</td>
                            <td className="px-3 py-2">{formatUsdCompact(row.gross_profit_usd)}</td>
                            <td className="px-3 py-2">{formatUsdCompact(row.total_opex_usd)}</td>
                            <td className="px-3 py-2 text-zinc-100">
                              {formatUsdCompact(row.ebitda_usd)}
                            </td>
                            <td className="px-3 py-2" style={{ color: theme.accent }}>
                              {formatPct(row.ebitda_margin_pct)}
                            </td>
                            <td className="px-3 py-2">{formatUsdCompact(row.ocf_usd)}</td>
                            <td className="px-3 py-2 text-emerald-400">
                              {formatUsdCompact(row.fcf_usd)}
                            </td>
                            <td className="py-2 pl-3 text-zinc-100">
                              {formatUsdCompact(row.ending_cash_usd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CockpitStageLayout>
            ))}

          {/* tab 2: pvm + fx variance bridge */}
          {activeTab === 'variance' &&
            (varianceData?.empty ? (
              <EmptyFilterState message={varianceData.message} onReset={handleResetAll} />
            ) : (
              <CockpitStageLayout
                theme={theme}
                kpiContent={
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="cockpit-pill inline-flex rounded-full p-0.5">
                        {(
                          [
                            ['revenue', 'Net Revenue'],
                            ['gross_profit', 'Gross Profit'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setVarianceMetric(key)}
                            className={`cursor-pointer rounded-full px-3.5 py-1 text-[11px] transition-colors ${
                              varianceMetric === key
                                ? 'bg-white/14 text-zinc-50'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {varianceData?.reconciliation && (
                        <div className="font-mono-num flex items-center gap-2 text-[11px] text-zinc-400">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              varianceData.reconciliation.passed
                                ? 'bg-emerald-400'
                                : 'bg-rose-500'
                            }`}
                          />
                          <span>
                            Bridge Residual {formatSci(varianceData.reconciliation.max_residual)}
                          </span>
                        </div>
                      )}
                    </div>

                    {varianceData?.summary && (
                      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                        <LiquidKpiCard
                          label="Budget"
                          value={formatUsdCompact(varianceData.summary.budget_usd)}
                        />
                        <LiquidKpiCard
                          label="Volume"
                          value={formatUsdSignedCompact(varianceData.summary.volume_effect_usd)}
                          deltaTone={
                            varianceData.summary.volume_effect_usd >= 0 ? 'positive' : 'negative'
                          }
                        />
                        <LiquidKpiCard
                          label="Mix"
                          value={formatUsdSignedCompact(varianceData.summary.mix_effect_usd)}
                          deltaTone={
                            varianceData.summary.mix_effect_usd >= 0 ? 'positive' : 'negative'
                          }
                        />
                        <LiquidKpiCard
                          label="Price / Take-Rate"
                          value={formatUsdSignedCompact(varianceData.summary.price_effect_usd)}
                          deltaTone={
                            varianceData.summary.price_effect_usd >= 0 ? 'positive' : 'negative'
                          }
                        />
                        <LiquidKpiCard
                          label="FX Translation"
                          value={formatUsdSignedCompact(varianceData.summary.fx_effect_usd)}
                          deltaTone={varianceData.summary.fx_effect_usd >= 0 ? 'positive' : 'negative'}
                        />
                        <LiquidKpiCard
                          label="Actual"
                          value={formatUsdCompact(varianceData.summary.actual_usd)}
                          delta={formatUsdSignedCompact(varianceData.summary.total_variance_usd)}
                          deltaTone={
                            varianceData.summary.total_variance_usd >= 0 ? 'positive' : 'negative'
                          }
                        />
                      </div>
                    )}
                  </div>
                }
              >
                <div className="space-y-10">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          varianceData?.grain ?? [],
                          `pvm_fx_bridge_${varianceMetric}.csv`,
                        )
                      }
                      className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-300"
                    >
                      <Download className="h-3 w-3" />
                      Export Bridge CSV
                    </button>
                  </div>

                  <WaterfallChart
                    steps={varianceData?.waterfall ?? []}
                    title={`${
                      varianceMetric === 'revenue' ? 'Net Revenue' : 'Gross Profit'
                    } Variance Bridge (Budget + Volume + Mix + Price + FX = Actual)`}
                  />

                  <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                    <div className="overflow-x-auto">
                      <h4 className="mb-3 text-xs font-medium tracking-[0.12em] uppercase text-zinc-400">
                        By Business Line (USD)
                      </h4>
                      <table className="font-mono-num w-full text-right text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-[10px] uppercase text-zinc-500">
                            <th className="py-2 text-left">Line</th>
                            <th className="px-2 py-2">Volume</th>
                            <th className="px-2 py-2">Mix</th>
                            <th className="px-2 py-2">Price</th>
                            <th className="px-2 py-2">FX</th>
                            <th className="py-2 pl-2">Total Var</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                          {(varianceData?.by_business_line ?? []).map((row) => (
                            <tr key={row.business_line} className="hover:bg-white/[0.025]">
                              <td className="py-2 text-left text-zinc-100">{row.business_line}</td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.volume_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.mix_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.price_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.fx_effect_usd)}
                              </td>
                              <td
                                className={`py-2 pl-2 ${
                                  row.total_variance_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {formatUsdSignedCompact(row.total_variance_usd)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="overflow-x-auto">
                      <h4 className="mb-3 text-xs font-medium tracking-[0.12em] uppercase text-zinc-400">
                        By Currency (USD)
                      </h4>
                      <table className="font-mono-num w-full text-right text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-[10px] uppercase text-zinc-500">
                            <th className="py-2 text-left">CCY</th>
                            <th className="px-2 py-2">Volume</th>
                            <th className="px-2 py-2">Mix</th>
                            <th className="px-2 py-2">Price</th>
                            <th className="px-2 py-2">FX</th>
                            <th className="py-2 pl-2">Total Var</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                          {(varianceData?.by_currency ?? []).map((row) => (
                            <tr key={row.currency} className="hover:bg-white/[0.025]">
                              <td className="py-2 text-left text-zinc-100">{row.currency}</td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.volume_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.mix_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.price_effect_usd)}
                              </td>
                              <td className="px-2 py-2">
                                {formatUsdSignedCompact(row.fx_effect_usd)}
                              </td>
                              <td
                                className={`py-2 pl-2 ${
                                  row.total_variance_usd >= 0 ? 'text-emerald-400' : 'text-rose-400'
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
                </div>
              </CockpitStageLayout>
            ))}

          {/* tab 3: forecast & scenarios */}
          {activeTab === 'forecast' &&
            (forecastData?.empty ? (
              <EmptyFilterState message={forecastData.message} onReset={handleResetAll} />
            ) : (
              <CockpitStageLayout
                theme={theme}
                kpiContent={
                  <div className="space-y-4">
                    <div className="font-mono-num text-xs text-zinc-400">
                      Active Horizon:{' '}
                      <span className="text-zinc-100">{assumptions.horizon_months}M</span> | Vol
                      Growth:{' '}
                      <span className="text-zinc-100">
                        {(assumptions.volume_growth_annual * 100).toFixed(0)}%
                      </span>{' '}
                      | FX Shock:{' '}
                      <span className="text-zinc-100">
                        {assumptions.fx_shock_pct >= 0 ? '+' : ''}
                        {(assumptions.fx_shock_pct * 100).toFixed(0)}%
                      </span>
                    </div>

                    {forecastData?.kpis && (
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <LiquidKpiCard
                          label={`${forecastData.kpis.horizon_months}M Forecast Revenue`}
                          value={formatUsdCompact(forecastData.kpis.cumulative_revenue_usd)}
                          delta={formatSignedPct(forecastData.kpis.revenue_vs_trailing_pct)}
                          deltaTone={
                            forecastData.kpis.revenue_vs_trailing_pct >= 0 ? 'positive' : 'negative'
                          }
                          sublabel="vs trailing"
                        />
                        <LiquidKpiCard
                          label={`${forecastData.kpis.horizon_months}M Forecast EBITDA`}
                          value={formatUsdCompact(forecastData.kpis.cumulative_ebitda_usd)}
                          delta={`${formatPct(forecastData.kpis.ebitda_margin_pct)} margin`}
                          deltaTone="positive"
                        />
                        <LiquidKpiCard
                          label={`${forecastData.kpis.horizon_months}M Forecast FCF`}
                          value={formatUsdCompact(forecastData.kpis.cumulative_fcf_usd)}
                          delta={formatSignedPct(forecastData.kpis.fcf_vs_trailing_pct)}
                          deltaTone={
                            forecastData.kpis.fcf_vs_trailing_pct >= 0 ? 'positive' : 'negative'
                          }
                          sublabel="vs trailing"
                        />
                        <LiquidKpiCard
                          label="Projected Ending Cash"
                          value={formatUsdCompact(forecastData.kpis.ending_cash_usd)}
                          delta={formatSignedPct(forecastData.kpis.cash_change_pct)}
                          deltaTone={forecastData.kpis.cash_change_pct >= 0 ? 'positive' : 'negative'}
                          sublabel="vs opening"
                        />
                      </div>
                    )}
                  </div>
                }
              >
                <div className="space-y-10">
                  <SplitPnlChart
                    data={forecastData?.monthly_statement ?? []}
                    xKey="period"
                    accent={theme.accent}
                    glowRgb={theme.glowRgb}
                    syncId="forecast-split"
                    title={`Driver-Based Forecast (${assumptions.horizon_months} Months) - P&L & Cash Flow`}
                    headerRight={
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            downloadCsv(
                              forecastData?.monthly_statement ?? [],
                              'driver_forecast_monthly.csv',
                            )
                          }
                          className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-200"
                        >
                          <Download className="h-3 w-3" />
                          Forecast CSV
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadCsv(
                              forecastData?.scenario_comparison ?? [],
                              'scenario_comparison.csv',
                            )
                          }
                          className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-200"
                        >
                          <Download className="h-3 w-3" />
                          Scenarios CSV
                        </button>
                      </div>
                    }
                  />

                  <ScenarioComparisonChart
                    rows={forecastData?.scenario_comparison ?? []}
                    accent={theme.accent}
                  />
                </div>
              </CockpitStageLayout>
            ))}

          {/* tab 4: monte carlo & tornado sensitivity */}
          {activeTab === 'monte-carlo' &&
            (mcData?.empty ? (
              <EmptyFilterState message={mcData.message} onReset={handleResetAll} />
            ) : (
              <CockpitStageLayout
                theme={theme}
                kpiContent={
                  mcData?.summary ? (
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-6">
                      <LiquidKpiCard
                        featured
                        className="sm:col-span-3"
                        label="P50 Ending Cash"
                        value={formatUsdCompact(mcData.summary.p50_ending_cash_usd)}
                        sublabel="median path"
                      />
                      <LiquidKpiCard
                        featured
                        className="sm:col-span-3"
                        label="P10 Minimum Cash"
                        value={formatUsdCompact(mcData.summary.p10_min_cash_usd)}
                        sublabel={`${mcPaths.toLocaleString('en-US')} paths`}
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="P10 Ending Cash"
                        value={formatUsdCompact(mcData.summary.p10_ending_cash_usd)}
                        sublabel="downside tail"
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="P90 Ending Cash"
                        value={formatUsdCompact(mcData.summary.p90_ending_cash_usd)}
                        deltaTone="positive"
                        sublabel="upside tail"
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="Prob. Negative Cash"
                        value={formatPct(mcData.summary.prob_negative_cash)}
                        delta={`P10 Runway ${mcData.summary.p10_runway_months.toFixed(0)}M`}
                        deltaTone={mcData.summary.prob_negative_cash === 0 ? 'positive' : 'negative'}
                      />
                    </div>
                  ) : (
                    <div className="font-mono-num text-xs text-zinc-500">
                      Running Monte Carlo simulation ({mcPaths.toLocaleString('en-US')} paths)...
                    </div>
                  )
                }
              >
                <div className="space-y-10">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="cockpit-pill inline-flex rounded-full p-0.5">
                      {(
                        [
                          ['cash', 'Ending Cash'],
                          ['fcf', 'Free Cash Flow'],
                          ['ebitda', 'EBITDA'],
                          ['rev', 'Net Revenue'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setMcMetric(k)}
                          className={`cursor-pointer rounded-full px-3 py-1 text-[11px] transition-colors ${
                            mcMetric === k
                              ? 'bg-white/14 text-zinc-50'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadCsv(mcData?.bands ?? [], 'monte_carlo_bands.csv')}
                      className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-300"
                    >
                      <Download className="h-3 w-3" />
                      Export Bands CSV
                    </button>
                  </div>

                  <MonteCarloFanChart
                    bands={mcData?.bands ?? []}
                    metric={mcMetric}
                    accent={theme.accent}
                    glowRgb={theme.glowRgb}
                  />

                  <div className="pt-4">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="cockpit-pill inline-flex rounded-full p-0.5">
                        {(
                          [
                            ['fcf', 'Cumulative FCF'],
                            ['ebitda', 'Cumulative EBITDA'],
                          ] as const
                        ).map(([k, label]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setTornadoTarget(k)}
                            className={`cursor-pointer rounded-full px-3 py-1 text-[11px] transition-colors ${
                              tornadoTarget === k
                                ? 'bg-white/14 text-zinc-50'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(mcData?.tornado ?? [], `tornado_${tornadoTarget}.csv`)
                        }
                        className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-300"
                      >
                        <Download className="h-3 w-3" />
                        Export Tornado CSV
                      </button>
                    </div>

                    <TornadoChart
                      rows={mcData?.tornado ?? []}
                      targetLabel={
                        tornadoTarget === 'fcf' ? 'Cumulative FCF' : 'Cumulative EBITDA'
                      }
                    />
                  </div>
                </div>
              </CockpitStageLayout>
            ))}

          {/* tab 5: driver kpis / unit economics */}
          {activeTab === 'unit-economics' &&
            (unitData?.empty ? (
              <EmptyFilterState message={unitData.message} onReset={handleResetAll} />
            ) : (
              <CockpitStageLayout
                theme={theme}
                kpiContent={
                  unitData?.kpis ? (
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-6">
                      <LiquidKpiCard
                        featured
                        className="sm:col-span-3"
                        label={`Active Users (${unitData.latest_period ?? ''})`}
                        value={unitData.kpis.active_users.toLocaleString('en-US', {
                          maximumFractionDigits: 0,
                        })}
                      />
                      <LiquidKpiCard
                        featured
                        className="sm:col-span-3"
                        label="Weighted LTV / CAC"
                        value={`${unitData.kpis.weighted_ltv_to_cac.toFixed(2)}x`}
                        deltaTone="positive"
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="Weighted ARPU"
                        value={`$${unitData.kpis.weighted_arpu_usd.toFixed(2)}`}
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="Weighted Take Rate"
                        value={formatPct(unitData.kpis.weighted_take_rate, 2)}
                      />
                      <LiquidKpiCard
                        className="sm:col-span-2"
                        label="Weighted Churn"
                        value={formatPct(unitData.kpis.weighted_churn_rate, 2)}
                      />
                    </div>
                  ) : null
                }
              >
                <div className="space-y-10">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => downloadCsv(unitData?.rows ?? [], 'driver_kpis.csv')}
                      className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-300"
                    >
                      <Download className="h-3 w-3" />
                      Export Driver KPIs CSV
                    </button>
                  </div>

                  <UnitEconomicsChart
                    data={unitData?.ltv_cac_trend ?? []}
                    businessLines={selectedBusinessLines}
                    accent={theme.accent}
                  />

                  <div className="overflow-x-auto">
                    <h4 className="mb-3 text-xs font-medium tracking-[0.12em] uppercase text-zinc-400">
                      Segment Unit Economics (Window Average)
                    </h4>
                    <table className="font-mono-num w-full text-right text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[10px] uppercase text-zinc-500">
                          <th className="py-2 text-left">Business Line</th>
                          <th className="px-2 py-2 text-left">Region</th>
                          <th className="px-2 py-2">Users</th>
                          <th className="px-2 py-2">ARPU</th>
                          <th className="px-2 py-2">Take Rate</th>
                          <th className="px-2 py-2">Churn</th>
                          <th className="px-2 py-2">CAC</th>
                          <th className="px-2 py-2">LTV Proxy</th>
                          <th className="py-2 pl-2">LTV / CAC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                        {(unitData?.segment_summary ?? []).map((row) => (
                          <tr
                            key={`${row.business_line}-${row.currency}`}
                            className="hover:bg-white/[0.025]"
                          >
                            <td className="py-2 text-left text-zinc-100">{row.business_line}</td>
                            <td className="px-2 py-2 text-left text-zinc-400">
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
                            <td className="px-2 py-2">
                              {formatUsdExact(row.actual_ltv_proxy_usd)}
                            </td>
                            <td className="py-2 pl-2 text-emerald-400">
                              {row.actual_ltv_to_cac.toFixed(2)}x
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CockpitStageLayout>
            ))}
        </div>
      </section>

      {/* slide-over tune model drawer */}
      <TuneModelDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        assumptions={assumptions}
        onChangeAssumptions={(next) => {
          setActivePreset('Custom');
          setAssumptions(next);
        }}
        mcPaths={mcPaths}
        onChangeMcPaths={setMcPaths}
        mcSeed={mcSeed}
        onChangeMcSeed={setMcSeed}
        onReset={handleResetAll}
      />
    </div>
  );
}
