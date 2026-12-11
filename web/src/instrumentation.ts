import * as Sentry from "@sentry/nextjs";

/** Loads Sentry for whichever runtime Next.js starts (does nothing without a DSN). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("../sentry.edge.config");
}

/** Reports errors thrown while rendering server components and route handlers. */
export const onRequestError = Sentry.captureRequestError;
