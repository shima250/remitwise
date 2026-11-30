/** Pure functions (no DOM) so they can be unit-tested in Node. */

/** Filters and sorts rate rows for the table. */
export function filterAndSort(rows, { search = '', region = 'all', favOnly = false, favourites = new Set(), eac = new Set(), sortKey = 'code', sortDir = 'asc' } = {}) {
  const q = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (favOnly && !favourites.has(r.code)) return false;
    if (region === 'EAC' && !eac.has(r.code)) return false;
    if (region !== 'all' && region !== 'EAC' && r.region !== region) return false;
    if (q && !r.code.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) return false;
    return true;
  });

  const value = (r) => (sortKey === 'inverse' ? 1 / r.rate : r[sortKey]);
  const dir = sortDir === 'desc' ? -1 : 1;
  return filtered.sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    // Rows with no data (e.g. missing 24h change) always go last.
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
}

/**
 * What the recipient receives from a provider.
 * Fees are taken from the amount sent; the FX markup is how much worse than mid-market the provider's rate is.
 */
export function quote({ amount, midRate, flatFee = 0, pctFee = 0, fxMarkup = 0 }) {
  const fees = flatFee + (amount * pctFee) / 100;
  const converted = Math.max(0, amount - fees);
  const providerRate = midRate * (1 - fxMarkup / 100);
  const received = converted * providerRate;
  const idealReceived = amount * midRate;
  const lostToFx = converted * midRate - received; // in target currency
  const totalCost = fees + lostToFx / midRate; // expressed in source currency
  return {
    received,
    providerRate,
    totalCost,
    totalCostPct: amount > 0 ? (totalCost / amount) * 100 : 0,
    idealReceived,
  };
}

export function toCsv(rows, base) {
  const esc = (v) => {
    const s = String(v ?? '');
    // Neutralise spreadsheet formula injection and quote when needed.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ['code', 'name', 'region', `rate_per_1_${base}`, `cost_in_${base}`, 'change_24h_pct'];
  const lines = rows.map((r) => [r.code, r.name, r.region, r.rate, 1 / r.rate, r.change ?? ''].map(esc).join(','));
  return [header.join(','), ...lines].join('\n');
}
