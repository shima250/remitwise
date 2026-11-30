import { AppError } from '../server/lib/errors.js';

export const silentLogger = { warn() {}, error() {}, log() {} };

/** Builds a fake fetchJson that answers ExchangeRate-API and fawazahmed0 URLs from fixtures. */
export function fakeFetch({ primaryDown = false, fawazDown = false, primaryError = null } = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (url.includes('exchangerate-api.com')) {
      if (primaryDown) throw new AppError('down', { status: 502, code: 'UPSTREAM_UNREACHABLE', retryable: true });
      if (primaryError) return { result: 'error', 'error-type': primaryError };
      if (url.endsWith('/codes')) {
        return { result: 'success', supported_codes: [['USD', 'United States Dollar'], ['RWF', 'Rwandan Franc'], ['KES', 'Kenyan Shilling'], ['EUR', 'Euro']] };
      }
      const base = url.split('/').pop();
      return {
        result: 'success',
        base_code: base,
        time_last_update_utc: 'Mon, 30 Nov 2026 00:00:01 +0000',
        conversion_rates: { USD: 1, RWF: 1450, KES: 129, EUR: 0.92 },
      };
    }
    if (fawazDown) throw new AppError('down', { status: 502, code: 'UPSTREAM_UNREACHABLE', retryable: true });
    if (url.endsWith('currencies.json')) return { usd: 'US Dollar', rwf: 'Rwandan franc', btc: 'Bitcoin', kes: 'Kenyan shilling' };
    const tag = url.includes('jsdelivr') ? url.match(/currency-api@([^/]+)/)[1] : url.match(/https:\/\/([^.]+)\./)[1];
    const date = tag === 'latest' ? '2026-11-30' : tag;
    const day = Number(date.slice(8, 10));
    return { date, usd: { usd: 1, rwf: 1400 + day, kes: 129, eur: 0.92, btc: 0.00001 } };
  };
  fn.calls = calls;
  return fn;
}
