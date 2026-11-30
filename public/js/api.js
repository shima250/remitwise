/** Thin client for the RemitWise backend. Never talks to third-party APIs directly, so no key reaches the browser. */

export class ApiError extends Error {
  constructor(message, { code = 'UNKNOWN', status = 0, retryable = true } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

let lastServedBy = null;
const listeners = new Set();
export const onServedBy = (fn) => listeners.add(fn);

export async function api(path, params = {}, { timeoutMs = 15000 } = {}) {
  const url = new URL(`/api/${path}`, window.location.origin);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
  } catch (err) {
    throw new ApiError(
      err.name === 'AbortError'
        ? 'The server took too long to respond. Check your connection and try again.'
        : 'Could not reach the RemitWise server. Check your internet connection.',
      { code: 'NETWORK' },
    );
  } finally {
    clearTimeout(timer);
  }

  const servedBy = res.headers.get('X-Served-By');
  if (servedBy && servedBy !== lastServedBy) {
    lastServedBy = servedBy;
    listeners.forEach((fn) => fn(servedBy));
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON (e.g. an HTML 502 page from the load balancer)
  }

  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(err?.message || `Request failed (HTTP ${res.status}).`, {
      code: err?.code || `HTTP_${res.status}`,
      status: res.status,
      retryable: err?.retryable ?? res.status >= 500,
    });
  }
  if (!body) throw new ApiError('The server sent an unreadable response.', { code: 'BAD_RESPONSE' });
  return body;
}
