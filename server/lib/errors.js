/** Error with an HTTP status and a machine-readable code the frontend can act on. */
export class AppError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', retryable = false } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export const badRequest = (message, code = 'BAD_REQUEST') =>
  new AppError(message, { status: 400, code });

export const upstreamError = (message, code = 'UPSTREAM_ERROR', retryable = true) =>
  new AppError(message, { status: 502, code, retryable });
