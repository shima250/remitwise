/** Formats rates with enough significant digits for both 0.00069 and 1452.3. */
export function formatRate(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 5 : 8;
  return value.toLocaleString(undefined, { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits });
}

export function formatMoney(value, currency) {
  if (!Number.isFinite(value)) return '-';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
  }
}

export function formatPct(value, { sign = true } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const s = sign && value > 0 ? '+' : '';
  return `${s}${value.toFixed(2)}%`;
}

/** Parses user-typed numbers, accepting "1,000.50" and "1 000". Returns NaN when invalid. */
export function parseNumber(input) {
  const cleaned = String(input).trim().replace(/[\s,]/g, '');
  if (!/^\d*\.?\d+$/.test(cleaned) && !/^\d+\.$/.test(cleaned)) return NaN;
  return Number(cleaned);
}
