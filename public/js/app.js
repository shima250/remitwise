import { api, onServedBy } from './api.js';
import { formatMoney, formatPct, formatRate, parseNumber } from './format.js';
import { filterAndSort, quote, toCsv } from './logic.js';
import { renderLineChart, showChartMessage } from './chart.js';

const EAC = new Set(['RWF', 'KES', 'UGX', 'TZS', 'BIF', 'SSP', 'CDF', 'SOS']);
const DEFAULT_PROVIDERS = [
  { name: 'Bank wire (example)', flatFee: 25, pctFee: 0, fxMarkup: 3 },
  { name: 'Mobile money app (example)', flatFee: 0, pctFee: 1.5, fxMarkup: 1 },
  { name: 'Cash agent (example)', flatFee: 5, pctFee: 3, fxMarkup: 2 },
];

const $ = (id) => document.getElementById(id);

// ---------- Persistent settings (browser storage can be unavailable; never let that break the app) ----------
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(`remitwise:${key}`);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`remitwise:${key}`, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
};

const state = {
  base: store.get('base', 'USD'),
  currencies: [],
  rows: [],
  meta: null,
  search: '',
  region: 'all',
  favOnly: false,
  favourites: new Set(store.get('favourites', ['RWF', 'KES', 'UGX', 'NGN'])),
  sortKey: 'code',
  sortDir: 'asc',
  trendTarget: 'RWF',
  trendDays: 30,
  providers: store.get('providers', DEFAULT_PROVIDERS),
};

// ---------- Banner (errors & warnings) ----------
let retryAction = null;
function showBanner(message, { type = 'warn', retry = null } = {}) {
  $('banner').hidden = false;
  $('banner').classList.toggle('error', type === 'error');
  $('banner-text').textContent = message;
  retryAction = retry;
  $('banner-retry').hidden = !retry;
}
function hideBanner() {
  $('banner').hidden = true;
  retryAction = null;
}
$('banner-close').addEventListener('click', hideBanner);
$('banner-retry').addEventListener('click', () => {
  const action = retryAction;
  hideBanner();
  action?.();
});

onServedBy((name) => {
  $('served-by').textContent = `server: ${name}`;
});

const debounce = (fn, ms = 300) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

// ---------- Currency selects ----------
function fillSelect(select, value) {
  select.replaceChildren(
    ...state.currencies.map((c) => {
      const opt = document.createElement('option');
      opt.value = c.code;
      opt.textContent = `${c.code}: ${c.name}`;
      return opt;
    }),
  );
  if (state.currencies.some((c) => c.code === value)) select.value = value;
}

async function loadCurrencies() {
  const data = await api('currencies');
  state.currencies = data.currencies.sort((a, b) => a.code.localeCompare(b.code));
  fillSelect($('base-select'), state.base);
  fillSelect($('conv-from'), state.base);
  fillSelect($('conv-to'), 'RWF');
  fillSelect($('remit-from'), 'USD');
  fillSelect($('remit-to'), 'RWF');

  const regionSelect = $('region-filter');
  for (const region of data.regions) {
    const opt = document.createElement('option');
    opt.value = region;
    opt.textContent = region;
    regionSelect.append(opt);
  }
}

// ---------- Rates table ----------
function skeletonRows(n = 8) {
  return Array.from({ length: n }, () => {
    const tr = document.createElement('tr');
    for (let i = 0; i < 7; i += 1) {
      const td = document.createElement('td');
      const s = document.createElement('span');
      s.className = 'skeleton';
      td.append(s);
      tr.append(td);
    }
    return tr;
  });
}

function placeholderRow(text) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = 7;
  td.className = 'placeholder';
  td.textContent = text;
  tr.append(td);
  return tr;
}

/** Appends text to `parent`, wrapping the search match in <mark> without using innerHTML. */
function appendHighlighted(parent, text, query) {
  const q = query.trim().toLowerCase();
  const idx = q ? text.toLowerCase().indexOf(q) : -1;
  if (idx === -1) {
    parent.textContent = text;
    return;
  }
  const mark = document.createElement('mark');
  mark.textContent = text.slice(idx, idx + q.length);
  parent.append(text.slice(0, idx), mark, text.slice(idx + q.length));
}

function renderTable() {
  const body = $('rates-body');
  if (!state.rows.length) return;

  const rows = filterAndSort(state.rows, { ...state, eac: EAC });
  document.querySelectorAll('.sort').forEach((btn) => {
    btn.setAttribute('aria-sort', btn.dataset.key === state.sortKey ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
  });
  $('rates-count').textContent = `Showing ${rows.length} of ${state.rows.length} currencies`;

  if (!rows.length) {
    body.replaceChildren(placeholderRow(state.favOnly && !state.favourites.size ? 'No favourites yet. Tap ☆ on any row to add one.' : 'No currencies match your search or filters.'));
    return;
  }

  body.replaceChildren(
    ...rows.map((r) => {
      const tr = document.createElement('tr');
      tr.dataset.code = r.code;
      if (r.code === state.trendTarget) tr.classList.add('selected');

      const favTd = document.createElement('td');
      const fav = document.createElement('button');
      fav.type = 'button';
      fav.className = 'fav';
      const isFav = state.favourites.has(r.code);
      fav.textContent = isFav ? '★' : '☆';
      fav.setAttribute('aria-pressed', String(isFav));
      fav.setAttribute('aria-label', `${isFav ? 'Remove' : 'Add'} ${r.code} ${isFav ? 'from' : 'to'} favourites`);
      fav.dataset.fav = r.code;
      favTd.append(fav);

      const code = document.createElement('td');
      code.className = 'code';
      appendHighlighted(code, r.code, state.search);
      const name = document.createElement('td');
      appendHighlighted(name, r.name, state.search);
      const region = document.createElement('td');
      region.textContent = EAC.has(r.code) ? `${r.region} · EAC` : r.region;
      const rate = document.createElement('td');
      rate.className = 'num';
      rate.textContent = formatRate(r.rate);
      const inverse = document.createElement('td');
      inverse.className = 'num';
      inverse.textContent = `${formatRate(1 / r.rate)} ${state.base}`;
      const change = document.createElement('td');
      change.className = `num ${r.change > 0 ? 'up' : r.change < 0 ? 'down' : ''}`;
      change.textContent = formatPct(r.change);
      if (r.change !== null) change.title = `${r.code} ${r.change > 0 ? 'weakened' : 'strengthened'} against ${state.base} since yesterday`;

      tr.append(favTd, code, name, region, rate, inverse, change);
      return tr;
    }),
  );
}

async function loadRates() {
  $('rates-body').replaceChildren(...skeletonRows());
  $('rates-meta').textContent = '';
  try {
    const data = await api('rates', { base: state.base });
    state.rows = data.rates;
    state.meta = data;
    document.querySelectorAll('.base-code').forEach((n) => (n.textContent = state.base));
    $('rates-base-label').textContent = `vs ${state.base}`;
    const updated = new Date(data.updatedAt);
    $('rates-meta').textContent = `Source: ${data.source} · Updated ${Number.isNaN(updated.getTime()) ? data.updatedAt : updated.toLocaleString()}${data.cached ? ' · cached' : ''}`;
    if (data.stale) showBanner('Live rates are temporarily unavailable. Showing the most recent saved rates.', { retry: loadRates });
    else if (data.source.includes('fallback')) showBanner('Main rate provider unavailable. Using the backup data source.');
    renderTable();
  } catch (err) {
    state.rows = [];
    $('rates-body').replaceChildren(placeholderRow('Rates could not be loaded.'));
    $('rates-count').textContent = '';
    showBanner(err.message, { type: 'error', retry: err.retryable ? loadRates : null });
  }
}

// ---------- Converter ----------
let convertSeq = 0;
async function runConvert() {
  const amountInput = $('conv-amount');
  const amount = parseNumber(amountInput.value);
  const from = $('conv-from').value;
  const to = $('conv-to').value;
  const errorEl = $('conv-error');

  if (!Number.isFinite(amount) || amount <= 0) {
    amountInput.setAttribute('aria-invalid', 'true');
    errorEl.textContent = 'Enter an amount greater than 0, e.g. 250 or 1,000.50';
    $('conv-output').textContent = '-';
    $('conv-rate').textContent = '';
    return;
  }
  amountInput.removeAttribute('aria-invalid');
  errorEl.textContent = '';
  if (!from || !to) return;

  const seq = ++convertSeq;
  $('conv-output').textContent = '…';
  try {
    const data = await api('convert', { from, to, amount });
    if (seq !== convertSeq) return; // a newer request superseded this one
    $('conv-output').textContent = formatMoney(data.result, to);
    $('conv-rate').textContent = `1 ${from} = ${formatRate(data.rate)} ${to} · 1 ${to} = ${formatRate(1 / data.rate)} ${from}`;
  } catch (err) {
    if (seq !== convertSeq) return;
    $('conv-output').textContent = '-';
    errorEl.textContent = err.message;
  }
}
const runConvertDebounced = debounce(runConvert, 350);

// ---------- Trend ----------
let trendSeq = 0;
async function loadTrend() {
  const base = state.base;
  const target = state.trendTarget === base ? (base === 'USD' ? 'EUR' : 'USD') : state.trendTarget;
  $('trend-pair').textContent = `${base} → ${target}`;
  $('trend-stats').replaceChildren();
  showChartMessage($('trend-chart'), 'Loading trend…');

  const seq = ++trendSeq;
  try {
    const data = await api('history', { base, target, days: state.trendDays });
    if (seq !== trendSeq) return;
    renderLineChart($('trend-chart'), data.points, { label: target });
    const stats = [
      ['Low', formatRate(data.stats.min)],
      ['High', formatRate(data.stats.max)],
      ['Average', formatRate(data.stats.average)],
      ['Change', formatPct(data.stats.changePct)],
    ];
    $('trend-stats').replaceChildren(
      ...stats.map(([k, v]) => {
        const div = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        if (k === 'Change') dd.className = data.stats.changePct > 0 ? 'up' : data.stats.changePct < 0 ? 'down' : '';
        div.append(dt, dd);
        return div;
      }),
    );
    lastTrend = data;
  } catch (err) {
    if (seq !== trendSeq) return;
    lastTrend = null;
    showChartMessage($('trend-chart'), `Trend unavailable: ${err.message}`);
  }
}
let lastTrend = null;
window.addEventListener(
  'resize',
  debounce(() => {
    if (lastTrend) renderLineChart($('trend-chart'), lastTrend.points, { label: lastTrend.target });
  }, 200),
);

// ---------- Remittance comparison ----------
let remitMidRate = null;

function numberInput(value, field, index) {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.className = 'num-input';
  input.value = String(value);
  input.dataset.field = field;
  input.dataset.index = String(index);
  input.setAttribute('aria-label', field);
  return input;
}

function renderRemit() {
  const body = $('remit-body');
  const amount = parseNumber($('remit-amount').value);
  const from = $('remit-from').value;
  const to = $('remit-to').value;
  const amountValid = Number.isFinite(amount) && amount > 0;
  $('remit-error').textContent = amountValid ? '' : 'Enter an amount greater than 0.';

  const quotes = state.providers.map((p) => (amountValid && remitMidRate ? quote({ amount, midRate: remitMidRate, ...p }) : null));
  const valid = quotes.filter(Boolean);
  const best = valid.length ? Math.max(...valid.map((q) => q.received)) : null;

  body.replaceChildren(
    ...state.providers.map((p, i) => {
      const tr = document.createElement('tr');
      const q = quotes[i];
      if (q && q.received === best && state.providers.length > 1) tr.classList.add('best');

      const nameTd = document.createElement('td');
      const name = document.createElement('input');
      name.type = 'text';
      name.value = p.name;
      name.maxLength = 40;
      name.dataset.field = 'name';
      name.dataset.index = String(i);
      name.setAttribute('aria-label', 'Provider name');
      nameTd.append(name);

      const cells = ['flatFee', 'pctFee', 'fxMarkup'].map((field) => {
        const td = document.createElement('td');
        td.className = 'num';
        td.append(numberInput(p[field], field, i));
        return td;
      });

      const cost = document.createElement('td');
      cost.className = 'num';
      cost.textContent = q ? `${formatMoney(q.totalCost, from)} (${q.totalCostPct.toFixed(1)}%)` : '-';
      const received = document.createElement('td');
      received.className = 'num';
      received.textContent = q ? formatMoney(q.received, to) : '-';
      if (q && q.received === best && state.providers.length > 1) {
        const tag = document.createElement('span');
        tag.className = 'best-tag';
        tag.textContent = 'Best';
        received.append(tag);
      }

      const removeTd = document.createElement('td');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.textContent = '×';
      remove.dataset.remove = String(i);
      remove.setAttribute('aria-label', `Remove ${p.name}`);
      removeTd.append(remove);

      tr.append(nameTd, ...cells, cost, received, removeTd);
      return tr;
    }),
  );

  if (!state.providers.length) body.replaceChildren(placeholderRow('No providers. Add one to compare.'));
}

/** Updates only the computed cells so typing in an input does not lose focus. */
function refreshRemitResults() {
  const focused = document.activeElement;
  const focusInfo = focused?.dataset?.field ? { field: focused.dataset.field, index: focused.dataset.index, pos: focused.selectionStart } : null;
  renderRemit();
  if (focusInfo) {
    const again = $('remit-body').querySelector(`[data-field="${focusInfo.field}"][data-index="${focusInfo.index}"]`);
    again?.focus();
    try {
      again?.setSelectionRange(focusInfo.pos, focusInfo.pos);
    } catch {
      /* ignore */
    }
  }
}

async function loadRemitRate() {
  const from = $('remit-from').value;
  const to = $('remit-to').value;
  if (!from || !to) return;
  remitMidRate = null;
  renderRemit();
  try {
    const data = await api('convert', { from, to, amount: 1 });
    remitMidRate = data.rate;
    renderRemit();
  } catch (err) {
    $('remit-error').textContent = `Could not load the ${from} → ${to} rate: ${err.message}`;
  }
}

// ---------- Event wiring ----------
function wireEvents() {
  $('base-select').addEventListener('change', (e) => {
    state.base = e.target.value;
    store.set('base', state.base);
    loadRates();
    loadTrend();
  });

  $('search').addEventListener('input', debounce((e) => {
    state.search = e.target.value;
    renderTable();
  }, 150));
  $('region-filter').addEventListener('change', (e) => {
    state.region = e.target.value;
    renderTable();
  });
  $('fav-only').addEventListener('change', (e) => {
    state.favOnly = e.target.checked;
    renderTable();
  });

  document.querySelectorAll('.sort').forEach((btn) =>
    btn.addEventListener('click', () => {
      const key = btn.dataset.key;
      if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = key;
        state.sortDir = ['rate', 'inverse', 'change'].includes(key) ? 'desc' : 'asc';
      }
      renderTable();
    }),
  );

  $('rates-body').addEventListener('click', (e) => {
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      const code = favBtn.dataset.fav;
      if (state.favourites.has(code)) state.favourites.delete(code);
      else state.favourites.add(code);
      store.set('favourites', [...state.favourites]);
      renderTable();
      return;
    }
    const row = e.target.closest('tr[data-code]');
    if (row) {
      state.trendTarget = row.dataset.code;
      renderTable();
      loadTrend();
      $('conv-from').value = state.base;
      $('conv-to').value = row.dataset.code;
      runConvert();
    }
  });

  $('export-csv').addEventListener('click', () => {
    const rows = filterAndSort(state.rows, { ...state, eac: EAC });
    if (!rows.length) return showBanner('Nothing to export. Adjust your filters first.');
    const blob = new Blob([toCsv(rows, state.base)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `remitwise-rates-${state.base}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.querySelectorAll('#trend-range button').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('#trend-range button').forEach((b) => b.classList.toggle('active', b === btn));
      state.trendDays = Number(btn.dataset.days);
      loadTrend();
    }),
  );

  $('convert-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runConvert();
  });
  $('conv-amount').addEventListener('input', runConvertDebounced);
  $('conv-from').addEventListener('change', runConvert);
  $('conv-to').addEventListener('change', runConvert);
  $('conv-swap').addEventListener('click', () => {
    const from = $('conv-from').value;
    $('conv-from').value = $('conv-to').value;
    $('conv-to').value = from;
    runConvert();
  });

  $('remit-form').addEventListener('submit', (e) => e.preventDefault());
  $('remit-amount').addEventListener('input', debounce(refreshRemitResults, 200));
  $('remit-from').addEventListener('change', loadRemitRate);
  $('remit-to').addEventListener('change', loadRemitRate);

  $('remit-body').addEventListener('input', debounce((e) => {
    const { field, index } = e.target.dataset;
    if (!field) return;
    const provider = state.providers[Number(index)];
    if (field === 'name') provider.name = e.target.value.slice(0, 40) || 'Provider';
    else {
      const n = parseNumber(e.target.value || '0');
      const invalid = !Number.isFinite(n) || n < 0 || (field !== 'flatFee' && n >= 100);
      e.target.setAttribute('aria-invalid', String(invalid));
      if (invalid) return;
      provider[field] = n;
    }
    store.set('providers', state.providers);
    refreshRemitResults();
  }, 250));

  $('remit-body').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    state.providers.splice(Number(btn.dataset.remove), 1);
    store.set('providers', state.providers);
    renderRemit();
  });
  $('remit-add').addEventListener('click', () => {
    state.providers.push({ name: `Provider ${state.providers.length + 1}`, flatFee: 0, pctFee: 1, fxMarkup: 1 });
    store.set('providers', state.providers);
    renderRemit();
  });
  $('remit-reset').addEventListener('click', () => {
    state.providers = structuredClone(DEFAULT_PROVIDERS);
    store.set('providers', state.providers);
    renderRemit();
  });
}

// ---------- Boot ----------
async function init() {
  wireEvents();
  renderRemit();
  try {
    await loadCurrencies();
  } catch (err) {
    showBanner(`Could not load the currency list: ${err.message}`, { type: 'error', retry: () => window.location.reload() });
    $('rates-body').replaceChildren(placeholderRow('Currency list unavailable.'));
    return;
  }
  await Promise.all([loadRates(), loadTrend(), runConvert(), loadRemitRate()]);
}

init();
