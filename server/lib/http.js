import { AppError, upstreamError } from './errors.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * fetch() wrapper for upstream APIs: timeout, retry on network errors / 5xx / 429,
 * and JSON parsing with a clear error when the body is not valid JSON.
 */
export async function fetchJson(url, { timeoutMs = 6000, retries = 1, fetchImpl = globalThis.fetch } = {}) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(250 * attempt);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetchImpl(url, {
        signal: controller.signal,
        headers: { accept: 'application/json', 'user-agent': 'RemitWise/1.0' },
      });

      if (!res.ok) {
        const retryable = res.status >= 500 || res.status === 429;
        lastError = new AppError(`Upstream responded with HTTP ${res.status}`, {
          status: res.status === 404 ? 404 : 502,
          code: res.status === 429 ? 'UPSTREAM_RATE_LIMITED' : `UPSTREAM_HTTP_${res.status}`,
          retryable,
        });
        if (!retryable) throw lastError;
        continue;
      }

      try {
        return await res.json();
      } catch {
        throw upstreamError('Upstream returned an invalid (non-JSON) response', 'UPSTREAM_BAD_JSON', false);
      }
    } catch (err) {
      if (err instanceof AppError && !err.retryable) throw err;
      lastError =
        err instanceof AppError
          ? err
          : upstreamError(
              err.name === 'AbortError' ? `Upstream timed out after ${timeoutMs} ms` : 'Could not reach upstream API',
              err.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
            );
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
