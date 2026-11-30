import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRatesService, shiftDate } from '../server/services/rates.js';
import { TTLCache } from '../server/lib/cache.js';
import { fakeFetch, silentLogger } from './helpers.js';

test('shiftDate moves across month boundaries', () => {
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
});

test('latest rates come from the primary API when a key is set', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch(), logger: silentLogger });
  const data = await svc.getLatest('USD');
  assert.equal(data.source, 'ExchangeRate-API');
  assert.equal(data.rates.RWF, 1450);
});

test('falls back to the free API when the primary is down', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch({ primaryDown: true }), logger: silentLogger });
  const data = await svc.getLatest('USD');
  assert.match(data.source, /fallback/);
  assert.equal(data.rates.RWF, 1430);
  assert.equal(data.rates.BTC, undefined, 'crypto is filtered out');
});

test('falls back when the key has no quota left', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch({ primaryError: 'quota-reached' }), logger: silentLogger });
  assert.match((await svc.getLatest('USD')).source, /fallback/);
});

test('works without any API key', async () => {
  const svc = createRatesService({ fetchJson: fakeFetch(), logger: silentLogger });
  const table = await svc.getRatesTable('USD');
  assert.ok(table.rates.find((r) => r.code === 'RWF'));
});

test('responses are cached', async () => {
  const fetch = fakeFetch();
  const svc = createRatesService({ apiKey: 'k', fetchJson: fetch, logger: silentLogger });
  await svc.getLatest('USD');
  const second = await svc.getLatest('USD');
  assert.equal(second.cached, true);
  assert.equal(fetch.calls.filter((u) => u.includes('latest/USD')).length, 1);
});

test('serves stale cache when every upstream fails', async () => {
  let now = 0;
  const cache = new TTLCache({ now: () => now });
  let healthy = true;
  const ok = fakeFetch();
  const fetchJson = (url) => (healthy ? ok(url) : Promise.reject(new Error('down')));
  const svc = createRatesService({ apiKey: 'k', fetchJson, cache, logger: silentLogger });
  await svc.getLatest('USD');
  healthy = false;
  now += 2 * 60 * 60 * 1000; // past the 1h TTL
  const data = await svc.getLatest('USD');
  assert.equal(data.stale, true);
  assert.equal(data.rates.RWF, 1450);
});

test('throws when upstreams fail and nothing is cached', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch({ primaryDown: true, fawazDown: true }), logger: silentLogger });
  await assert.rejects(svc.getLatest('USD'), { code: 'UPSTREAM_UNREACHABLE' });
});

test('rate table includes names, regions and 24h change', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch(), logger: silentLogger });
  const table = await svc.getRatesTable('USD');
  const rwf = table.rates.find((r) => r.code === 'RWF');
  assert.equal(rwf.name, 'Rwandan Franc');
  assert.equal(rwf.region, 'Africa');
  // fixture: today 1430 (day 30), yesterday 1429 (day 29)
  assert.ok(Math.abs(rwf.change - ((1430 - 1429) / 1429) * 100) < 1e-9);
  assert.ok(!table.rates.some((r) => r.code === 'USD'), 'base currency is excluded');
});

test('history returns sorted points and stats', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch(), logger: silentLogger });
  const h = await svc.getHistory('USD', 'RWF', 7);
  assert.equal(h.points.length, 8);
  assert.deepEqual(h.points.map((p) => p.date), [...h.points.map((p) => p.date)].sort());
  assert.equal(h.points.at(-1).date, '2026-11-30');
  assert.ok(h.stats.max >= h.stats.min);
});

test('convert multiplies by the rate', async () => {
  const svc = createRatesService({ apiKey: 'k', fetchJson: fakeFetch(), logger: silentLogger });
  const r = await svc.convert('USD', 'RWF', 10);
  assert.equal(r.result, 14500);
});
