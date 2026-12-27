import * as Sentry from '@sentry/node';
import { env } from '../config/env';

/** Works with Sentry or any Sentry-compatible server. Off unless SENTRY_DSN is set. */
export function startMonitoring() {
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    // The SDK collects all of this by default. Reports hold citizens' locations and words, so none of it leaves.
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, genAI: { inputs: false, outputs: false },
    },
  });
}
export function captureError(err: unknown, requestId?: string) {
  if (env.SENTRY_DSN) Sentry.captureException(err, { tags: { requestId } });
}
