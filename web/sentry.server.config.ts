// Error reporting on the server (route handlers, server components). Off unless SENTRY_DSN is set.
import * as Sentry from "@sentry/nextjs";
import { SENTRY_DATA, sentryEnvironment } from "./src/lib/sentry-options";

const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({ dsn, environment: sentryEnvironment(), tracesSampleRate: 0.1, dataCollection: SENTRY_DATA });
}
