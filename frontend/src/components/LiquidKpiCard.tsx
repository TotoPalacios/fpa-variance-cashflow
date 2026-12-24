interface LiquidKpiCardProps {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  sublabel?: string;
  featured?: boolean;
  className?: string;
}

export function LiquidKpiCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  sublabel,
  featured = false,
  className = '',
}: LiquidKpiCardProps) {
  const deltaColor =
    deltaTone === 'positive'
      ? 'text-[#34D399]'
      : deltaTone === 'negative'
        ? 'text-[#FB7185]'
        : 'text-[#94A3B8]';

  return (
    <div
      className={`liquid-glass flex flex-col justify-between rounded-2xl ${
        featured ? 'px-6 py-5' : 'px-5 py-4'
      } ${className}`}
    >
      <div className="text-[11px] font-medium tracking-[0.12em] uppercase text-[#A1A1AA]">
        {label}
      </div>
      <div
        className={`font-mono-num mt-2.5 font-semibold tracking-tight text-[#FAFAFA] ${
          featured ? 'text-3xl sm:text-[32px]' : 'text-2xl sm:text-[26px]'
        }`}
      >
        {value}
      </div>
      {(delta || sublabel) && (
        <div className="font-mono-num mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {delta && <span className={deltaColor}>{delta}</span>}
          {sublabel && <span className="text-[#94A3B8]">{sublabel}</span>}
        </div>
      )}
    </div>
  );
}
