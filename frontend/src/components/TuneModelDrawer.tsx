import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import type { ForecastAssumptions } from '../lib/types';

interface TuneModelDrawerProps {
  open: boolean;
  onClose: () => void;
  assumptions: ForecastAssumptions;
  onChangeAssumptions: (next: ForecastAssumptions) => void;
  mcPaths: number;
  onChangeMcPaths: (val: number) => void;
  mcSeed: number;
  onChangeMcSeed: (val: number) => void;
  onReset: () => void;
}

function AccordionSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  return (
    <div className="border-b border-white/[0.06] py-4">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-medium tracking-[0.12em] uppercase text-zinc-300"
      >
        <span>{title}</span>
        <ChevronDown
          className={`h-4 w-4 text-zinc-500 transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>
      {expanded && <div className="mt-4 space-y-4">{children}</div>}
    </div>
  );
}

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono-num text-zinc-100">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cockpit-slider"
      />
    </div>
  );
}

export function TuneModelDrawer({
  open,
  onClose,
  assumptions,
  onChangeAssumptions,
  mcPaths,
  onChangeMcPaths,
  mcSeed,
  onChangeMcSeed,
  onReset,
}: TuneModelDrawerProps) {
  const update = <K extends keyof ForecastAssumptions>(
    key: K,
    val: ForecastAssumptions[K],
  ) => {
    onChangeAssumptions({ ...assumptions, [key]: val });
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs"
          />

          <motion.aside
            key="drawer-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-0 right-0 z-50 flex h-full w-full max-w-sm flex-col bg-[#090A0F]/92 px-6 py-5 backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                  Tune Model
                </h2>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Driver overrides &amp; Monte Carlo settings
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onReset}
                  title="Reset drivers to Base defaults"
                  className="cockpit-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-zinc-300"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Tune Model drawer"
                  className="cockpit-pill cursor-pointer rounded-full p-1.5 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              <AccordionSection title="Growth & Monetization" defaultOpen={true}>
                <SliderRow
                  label="Forecast Horizon"
                  valueLabel={`${assumptions.horizon_months}M`}
                  min={12}
                  max={24}
                  step={1}
                  value={assumptions.horizon_months}
                  onChange={(v) => update('horizon_months', v)}
                />
                <SliderRow
                  label="Annual Volume Growth"
                  valueLabel={`${(assumptions.volume_growth_annual * 100).toFixed(0)}%`}
                  min={0}
                  max={35}
                  step={1}
                  value={Math.round(assumptions.volume_growth_annual * 100)}
                  onChange={(v) => update('volume_growth_annual', v / 100)}
                />
                <SliderRow
                  label="Take Rate Delta"
                  valueLabel={`${assumptions.take_rate_bps_delta > 0 ? '+' : ''}${assumptions.take_rate_bps_delta.toFixed(0)} bps`}
                  min={-50}
                  max={50}
                  step={5}
                  value={assumptions.take_rate_bps_delta}
                  onChange={(v) => update('take_rate_bps_delta', v)}
                />
                <SliderRow
                  label="Monthly Churn Delta"
                  valueLabel={`${assumptions.churn_bps_delta > 0 ? '+' : ''}${assumptions.churn_bps_delta.toFixed(0)} bps`}
                  min={-100}
                  max={100}
                  step={5}
                  value={assumptions.churn_bps_delta}
                  onChange={(v) => update('churn_bps_delta', v)}
                />
                <SliderRow
                  label="CAC Delta"
                  valueLabel={`${assumptions.cac_pct_delta > 0 ? '+' : ''}${(assumptions.cac_pct_delta * 100).toFixed(0)}%`}
                  min={-30}
                  max={30}
                  step={2}
                  value={Math.round(assumptions.cac_pct_delta * 100)}
                  onChange={(v) => update('cac_pct_delta', v / 100)}
                />
              </AccordionSection>

              <AccordionSection title="Working Capital & FX" defaultOpen={true}>
                <SliderRow
                  label="DSO Delta"
                  valueLabel={`${assumptions.dso_days_delta > 0 ? '+' : ''}${assumptions.dso_days_delta.toFixed(0)} days`}
                  min={-10}
                  max={15}
                  step={1}
                  value={assumptions.dso_days_delta}
                  onChange={(v) => update('dso_days_delta', v)}
                />
                <SliderRow
                  label="DPO Delta"
                  valueLabel={`${assumptions.dpo_days_delta > 0 ? '+' : ''}${assumptions.dpo_days_delta.toFixed(0)} days`}
                  min={-10}
                  max={15}
                  step={1}
                  value={assumptions.dpo_days_delta}
                  onChange={(v) => update('dpo_days_delta', v)}
                />
                <SliderRow
                  label="FX Shock vs USD"
                  valueLabel={`${assumptions.fx_shock_pct > 0 ? '+' : ''}${(assumptions.fx_shock_pct * 100).toFixed(0)}%`}
                  min={-20}
                  max={25}
                  step={1}
                  value={Math.round(assumptions.fx_shock_pct * 100)}
                  onChange={(v) => update('fx_shock_pct', v / 100)}
                />
              </AccordionSection>

              <AccordionSection title="Monte Carlo Engine" defaultOpen={false}>
                <SliderRow
                  label="Simulation Paths"
                  valueLabel={mcPaths.toLocaleString('en-US')}
                  min={500}
                  max={10000}
                  step={500}
                  value={mcPaths}
                  onChange={onChangeMcPaths}
                />
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="mc-seed-input" className="text-zinc-400">
                    Random Seed
                  </label>
                  <input
                    id="mc-seed-input"
                    type="number"
                    min={0}
                    max={999999}
                    value={mcSeed}
                    onChange={(e) => onChangeMcSeed(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-num cockpit-pill w-24 rounded-md px-2.5 py-1 text-right text-xs text-zinc-100"
                  />
                </div>
              </AccordionSection>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
