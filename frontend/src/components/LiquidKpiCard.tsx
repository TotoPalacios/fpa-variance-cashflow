interface LiquidKpiCardProps {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  sublabel?: string;
}

export function LiquidKpiCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  sublabel,
}: LiquidKpiCardProps) {
  const deltaColor =
    deltaTone === 'positive'
      ? 'text-emerald-400'
      : deltaTone === 'negative'
        ? 'text-rose-400'
        : 'text-zinc-400';

  return (
    <div className="liquid-glass rounded-xl px-5 py-4">
      <div className="text-[11px] font-medium tracking-[0.12em] uppercase text-zinc-400">
        {label}
      </div>
      <div className="font-mono-num mt-2 text-2xl font-semibold tracking-tight text-zinc-50 sm:text-[26px]">
        {value}
      </div>
      {(delta || sublabel) && (
        <div className="font-mono-num mt-1.5 flex items-center gap-2 text-xs">
          {delta && <span className={deltaColor}>{delta}</span>}
          {sublabel && <span className="text-zinc-500">{sublabel}</span>}
        </div>
      )}
    </div>
  );
}
