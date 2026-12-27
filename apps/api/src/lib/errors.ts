export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}
export const badRequest = (code: string, m: string, d?: unknown) => new AppError(400, code, m, d);
export const unauthorized = (m = 'Sign in to continue', code = 'UNAUTHENTICATED') => new AppError(401, code, m);
export const forbidden = (m = 'You do not have access to this') => new AppError(403, 'FORBIDDEN', m);
/** Also used for resources that exist but belong to someone else, so ids cannot be probed. */
export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, m: string, d?: unknown) => new AppError(409, code, m, d);
export const tooMany = (retryAfter: number) =>
  new AppError(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.', { retryAfterSeconds: retryAfter });
