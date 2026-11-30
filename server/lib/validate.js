import { badRequest } from './errors.js';

const CODE_RE = /^[A-Z]{3}$/;
export const ALLOWED_DAYS = [7, 30, 90, 180, 365];

/** Validates an ISO-4217-style currency code. Never echoes raw input back unescaped. */
export function parseCurrency(value, field, fallback) {
  if (value === undefined || value === '') {
    if (fallback) return fallback;
    throw badRequest(`"${field}" is required`, 'MISSING_PARAM');
  }
  const code = String(value).trim().toUpperCase();
  if (!CODE_RE.test(code)) {
    throw badRequest(`"${field}" must be a 3-letter currency code such as USD or RWF`, 'INVALID_CURRENCY');
  }
  return code;
}

export function parseAmount(value) {
  if (value === undefined || value === '') return 1;
  const str = String(value).trim();
  if (!/^\d{1,15}(\.\d{1,8})?$/.test(str)) {
    throw badRequest('"amount" must be a positive number', 'INVALID_AMOUNT');
  }
  const amount = Number(str);
  if (!(amount > 0) || amount > 1e12) {
    throw badRequest('"amount" must be greater than 0 and at most 1,000,000,000,000', 'INVALID_AMOUNT');
  }
  return amount;
}

export function parseDays(value) {
  if (value === undefined || value === '') return 30;
  const days = Number(value);
  if (!ALLOWED_DAYS.includes(days)) {
    throw badRequest(`"days" must be one of ${ALLOWED_DAYS.join(', ')}`, 'INVALID_DAYS');
  }
  return days;
}
