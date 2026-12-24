export function formatUsdCompact(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatUsdSignedCompact(val: number): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${formatUsdCompact(val)}`;
}

export function formatUsdExact(val: number): string {
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatPct(val: number, decimals = 1): string {
  return `${(val * 100).toFixed(decimals)}%`;
}

export function formatSignedPct(val: number, decimals = 1): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${(val * 100).toFixed(decimals)}%`;
}

export function formatSci(val: number): string {
  return val.toExponential(2);
}

export function downloadCsv(rows: object[], filename: string): void {
  if (!rows.length) return;
  const first = rows[0] as Record<string, unknown>;
  const headers = Object.keys(first);
  const escapeCell = (raw: unknown): string => {
    const str = raw === null || raw === undefined ? '' : String(raw);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.join(','),
    ...rows.map((r) => {
      const rec = r as Record<string, unknown>;
      return headers.map((h) => escapeCell(rec[h])).join(',');
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
