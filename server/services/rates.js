import { fetchJson as defaultFetchJson } from '../lib/http.js';
import { TTLCache } from '../lib/cache.js';
import { AppError, badRequest, upstreamError } from '../lib/errors.js';
import { regionOf } from '../data/regions.js';

/*
 * Two upstream data sources:
 *
 *  1. ExchangeRate-API (primary, needs an API key)  https://www.exchangerate-api.com/docs
 *     Latest rates for 160+ currencies and the list of supported currency names.
 *
 *  2. Fawaz Ahmed's free Currency API (no key)        https://github.com/fawazahmed0/exchange-api
 *     Daily snapshots by date. Used for trend charts and day-on-day change, and as an
 *     automatic fallback for latest rates if the primary API is down or out of quota.
 */

const PRIMARY_BASE = 'https://v6.exchangerate-api.com/v6';
const FAWAZ_EARLIEST = '2024-03-02';
const fawazUrls = (tag, path) => [
  `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/${path}`,
  `https://${tag}.currency-api.pages.dev/v1/${path}`,
];

const HOUR = 60 * 60 * 1000;
const TTL = {
  latest: HOUR, // free ExchangeRate-API plan updates once a day; 1h keeps us well inside quota
  codes: 24 * HOUR,
  snapshotLatest: HOUR,
  snapshotDated: 7 * 24 * HOUR, // historical data never changes
};

const isFiat = (code) => /^[A-Z]{3}$/.test(code) && regionOf(code) !== 'Other';

export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function shiftDate(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

export function createRatesService({ apiKey, fetchJson = defaultFetchJson, cache = new TTLCache(), logger = console } = {}) {
  const hasKey = Boolean(apiKey);

  /** Cache helper: fresh hit -> return; miss -> load; load fails -> serve stale if we have it. */
  async function cached(key, ttl, loader) {
    const hit = cache.get(key);
    if (hit?.fresh) return { ...hit.value, cached: true };
    try {
      const value = await loader();
      cache.set(key, value, ttl);
      return { ...value, cached: false };
    } catch (err) {
      if (hit) {
        logger.warn?.(`[rates] serving stale "${key}": ${err.message}`);
        return { ...hit.value, cached: true, stale: true };
      }
      throw err;
    }
  }

  async function fetchFirst(urls) {
    let lastErr;
    for (const url of urls) {
      try {
        return await fetchJson(url);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  // ---------- ExchangeRate-API (primary) ----------

  async function primary(path) {
    if (!hasKey) throw upstreamError('No EXCHANGE_RATE_API_KEY configured', 'NO_API_KEY', false);
    const data = await fetchJson(`${PRIMARY_BASE}/${encodeURIComponent(apiKey)}/${path}`);
    if (data?.result !== 'success') {
      const type = data?.['error-type'] ?? 'unknown';
      if (type === 'unsupported-code') throw badRequest('That currency is not supported', 'UNSUPPORTED_CURRENCY');
      throw upstreamError(`ExchangeRate-API error: ${type}`, `PRIMARY_${type.toUpperCase().replace(/-/g, '_')}`, false);
    }
    return data;
  }

  // ---------- Fawaz Currency API (snapshots / fallback) ----------

  async function snapshot(base, tag = 'latest') {
    const key = `snapshot:${base}:${tag}`;
    return cached(key, tag === 'latest' ? TTL.snapshotLatest : TTL.snapshotDated, async () => {
      let data;
      try {
        data = await fetchFirst(fawazUrls(tag, `currencies/${base.toLowerCase()}.json`));
      } catch (err) {
        if (err.status === 404 && tag === 'latest') throw badRequest('That currency is not supported', 'UNSUPPORTED_CURRENCY');
        throw err;
      }
      const raw = data?.[base.toLowerCase()];
      if (!raw || typeof raw !== 'object' || !data.date) {
        throw upstreamError('Currency API returned an unexpected format', 'UPSTREAM_BAD_FORMAT', false);
      }
      const rates = {};
      for (const [code, value] of Object.entries(raw)) {
        const upper = code.toUpperCase();
        if (isFiat(upper) && Number.isFinite(value) && value > 0) rates[upper] = value;
      }
      return { date: data.date, rates };
    });
  }

  // ---------- Public API ----------

  async function getCurrencies() {
    return cached('codes', TTL.codes, async () => {
      if (hasKey) {
        try {
          const data = await primary('codes');
          return {
            source: 'ExchangeRate-API',
            currencies: data.supported_codes.map(([code, name]) => ({ code, name, region: regionOf(code) })),
          };
        } catch (err) {
          logger.warn?.(`[rates] codes from primary failed, using fallback: ${err.message}`);
        }
      }
      const names = await fetchFirst(fawazUrls('latest', 'currencies.json'));
      const currencies = Object.entries(names)
        .map(([code, name]) => ({ code: code.toUpperCase(), name: name || code.toUpperCase() }))
        .filter((c) => isFiat(c.code))
        .map((c) => ({ ...c, region: regionOf(c.code) }));
      return { source: 'Currency API (fallback)', currencies };
    });
  }

  async function getLatest(base) {
    return cached(`latest:${base}`, TTL.latest, async () => {
      if (hasKey) {
        try {
          const data = await primary(`latest/${base}`);
          return {
            base,
            rates: data.conversion_rates,
            updatedAt: data.time_last_update_utc,
            source: 'ExchangeRate-API',
          };
        } catch (err) {
          if (err.code === 'UNSUPPORTED_CURRENCY') throw err;
          logger.warn?.(`[rates] primary latest failed, using fallback: ${err.message}`);
        }
      }
      const snap = await snapshot(base);
      return { base, rates: { ...snap.rates, [base]: 1 }, updatedAt: snap.date, source: 'Currency API (fallback)' };
    });
  }

  /** Day-on-day % change for every currency against `base`. Returns {} if unavailable. */
  async function getChanges(base) {
    try {
      const today = await snapshot(base);
      const yesterday = await snapshot(base, shiftDate(today.date, -1));
      const changes = {};
      for (const [code, now] of Object.entries(today.rates)) {
        const before = yesterday.rates[code];
        if (before) changes[code] = ((now - before) / before) * 100;
      }
      return changes;
    } catch (err) {
      logger.warn?.(`[rates] change data unavailable: ${err.message}`);
      return {};
    }
  }

  async function getRatesTable(base) {
    const [latest, changes, names] = await Promise.all([
      getLatest(base),
      getChanges(base),
      getCurrencies().catch(() => ({ currencies: [] })),
    ]);
    const nameOf = new Map(names.currencies.map((c) => [c.code, c.name]));
    const rates = Object.entries(latest.rates)
      .filter(([code]) => code !== base)
      .map(([code, rate]) => ({
        code,
        name: nameOf.get(code) ?? code,
        region: regionOf(code),
        rate,
        change: changes[code] ?? null,
      }));
    return {
      base,
      updatedAt: latest.updatedAt,
      source: latest.source,
      stale: Boolean(latest.stale),
      cached: latest.cached,
      rates,
    };
  }

  async function convert(from, to, amount) {
    const latest = await getLatest(from);
    const rate = latest.rates[to];
    if (!rate) throw badRequest(`No rate available for ${from} → ${to}`, 'UNSUPPORTED_CURRENCY');
    return {
      from,
      to,
      amount,
      rate,
      result: amount * rate,
      updatedAt: latest.updatedAt,
      source: latest.source,
      stale: Boolean(latest.stale),
    };
  }

  /** Samples up to `maxPoints` daily snapshots across the last `days` days. */
  async function getHistory(base, target, days, maxPoints = 16) {
    const latest = await snapshot(base);
    if (!latest.rates[target]) throw badRequest(`No history available for ${base} → ${target}`, 'UNSUPPORTED_CURRENCY');

    const points = Math.min(maxPoints, days + 1);
    const step = days / (points - 1);
    const dates = new Set();
    for (let i = points - 1; i >= 1; i -= 1) {
      const d = shiftDate(latest.date, -Math.round(i * step));
      if (d >= FAWAZ_EARLIEST) dates.add(d);
    }

    const results = await Promise.allSettled([...dates].map((d) => snapshot(base, d)));
    const series = results
      .filter((r) => r.status === 'fulfilled' && r.value.rates[target])
      .map((r) => ({ date: r.value.date, rate: r.value.rates[target] }));
    series.push({ date: latest.date, rate: latest.rates[target] });
    series.sort((a, b) => a.date.localeCompare(b.date));

    const unique = series.filter((p, i) => i === 0 || p.date !== series[i - 1].date);
    if (unique.length < 2) {
      throw new AppError('Not enough historical data to draw a trend', { status: 502, code: 'HISTORY_UNAVAILABLE' });
    }

    const values = unique.map((p) => p.rate);
    const first = values[0];
    const last = values[values.length - 1];
    return {
      base,
      target,
      days,
      points: unique,
      stats: {
        min: Math.min(...values),
        max: Math.max(...values),
        average: values.reduce((a, b) => a + b, 0) / values.length,
        changePct: ((last - first) / first) * 100,
      },
      source: 'Currency API (fawazahmed0)',
    };
  }

  return { getCurrencies, getLatest, getChanges, getRatesTable, convert, getHistory, hasKey, cache };
}
