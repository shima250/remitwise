import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterAndSort, quote, toCsv } from '../public/js/logic.js';
import { parseNumber } from '../public/js/format.js';

const rows = [
  { code: 'RWF', name: 'Rwandan Franc', region: 'Africa', rate: 1450, change: 0.2 },
  { code: 'KES', name: 'Kenyan Shilling', region: 'Africa', rate: 129, change: -0.1 },
  { code: 'EUR', name: 'Euro', region: 'Europe', rate: 0.92, change: null },
  { code: 'UGX', name: 'Ugandan Shilling', region: 'Africa', rate: 3700, change: 0.05 },
];
const eac = new Set(['RWF', 'KES', 'UGX']);

test('search matches code or name', () => {
  assert.deepEqual(filterAndSort(rows, { search: 'shilling' }).map((r) => r.code), ['KES', 'UGX']);
  assert.deepEqual(filterAndSort(rows, { search: 'eur' }).map((r) => r.code), ['EUR']);
});

test('region and EAC filters', () => {
  assert.equal(filterAndSort(rows, { region: 'Europe' }).length, 1);
  assert.equal(filterAndSort(rows, { region: 'EAC', eac }).length, 3);
});

test('favourites filter', () => {
  assert.deepEqual(filterAndSort(rows, { favOnly: true, favourites: new Set(['EUR']) }).map((r) => r.code), ['EUR']);
});

test('sorting by rate desc and nulls last on change', () => {
  assert.deepEqual(filterAndSort(rows, { sortKey: 'rate', sortDir: 'desc' }).map((r) => r.code), ['UGX', 'RWF', 'KES', 'EUR']);
  assert.equal(filterAndSort(rows, { sortKey: 'change', sortDir: 'desc' }).at(-1).code, 'EUR');
  assert.equal(filterAndSort(rows, { sortKey: 'change', sortDir: 'asc' }).at(-1).code, 'EUR');
});

test('remittance quote accounts for fees and FX markup', () => {
  const q = quote({ amount: 100, midRate: 1000, flatFee: 5, pctFee: 1, fxMarkup: 2 });
  // fees = 5 + 1 = 6 -> 94 converted at 980
  assert.equal(q.received, 94 * 980);
  assert.ok(Math.abs(q.totalCost - (6 + (94 * 20) / 1000)) < 1e-9);
  const free = quote({ amount: 100, midRate: 1000 });
  assert.equal(free.received, 100000);
  assert.equal(free.totalCost, 0);
});

test('CSV export escapes formula-like cells', () => {
  const csv = toCsv([{ code: 'XXX', name: '=HYPERLINK("x")', region: 'Other', rate: 2, change: null }], 'USD');
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
});

test('parseNumber accepts thousands separators and rejects junk', () => {
  assert.equal(parseNumber('1,000.50'), 1000.5);
  assert.equal(parseNumber(' 250 '), 250);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('-5')));
});
