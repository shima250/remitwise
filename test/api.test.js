import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { createRatesService } from '../server/services/rates.js';
import { fakeFetch, silentLogger } from './helpers.js';

let server;
let baseUrl;

before(async () => {
  const ratesService = createRatesService({ apiKey: 'k', fetchJson: fakeFetch(), logger: silentLogger });
  const app = createApp({ ratesService, serverName: 'test-web01', logger: silentLogger });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const get = async (path) => {
  const res = await fetch(baseUrl + path);
  const type = res.headers.get('content-type') || '';
  return { res, body: type.includes('json') ? await res.json() : await res.text() };
};

test('health reports which server answered', async () => {
  const { res, body } = await get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(body.server, 'test-web01');
  assert.equal(res.headers.get('x-served-by'), 'test-web01');
});

test('rates endpoint returns a table', async () => {
  const { res, body } = await get('/api/rates?base=usd');
  assert.equal(res.status, 200);
  assert.equal(body.base, 'USD');
  assert.ok(body.rates.length > 0);
});

test('invalid currency code is rejected with 400', async () => {
  const { res, body } = await get('/api/rates?base=<script>');
  assert.equal(res.status, 400);
  assert.equal(body.error.code, 'INVALID_CURRENCY');
  assert.ok(!JSON.stringify(body).includes('<script>'), 'input is not reflected');
});

test('convert validates the amount', async () => {
  const bad = await get('/api/convert?from=USD&to=RWF&amount=-5');
  assert.equal(bad.res.status, 400);
  const ok = await get('/api/convert?from=USD&to=RWF&amount=2');
  assert.equal(ok.body.result, 2900);
});

test('history rejects unsupported ranges and same-currency pairs', async () => {
  assert.equal((await get('/api/history?base=USD&target=RWF&days=13')).res.status, 400);
  assert.equal((await get('/api/history?base=USD&target=USD')).res.status, 400);
  assert.equal((await get('/api/history?base=USD&target=RWF&days=30')).res.status, 200);
});

test('unknown API route returns JSON 404', async () => {
  const { res, body } = await get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(body.error.code, 'NOT_FOUND');
});

test('serves the frontend with security headers', async () => {
  const { res, body } = await get('/');
  assert.equal(res.status, 200);
  assert.match(body, /RemitWise/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-powered-by'), null);
});
