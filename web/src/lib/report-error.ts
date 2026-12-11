/**
 * Sends a browser error to Sentry. Sentry's code is only downloaded when NEXT_PUBLIC_SENTRY_DSN is set,
 * so without it pages stay light (it's ~90 KB of JavaScript).
 */
export function reportClientError(error: unknown) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error)).catch(() => {});
}
