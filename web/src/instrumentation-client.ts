// Error reporting in the browser. Off unless NEXT_PUBLIC_SENTRY_DSN is set at build time; when it's off,
// Sentry's code isn't downloaded at all.
import { SENTRY_DATA, sentryEnvironment } from "@/lib/sentry-options";

type SentryModule = typeof import("@sentry/nextjs");
let sentry: SentryModule | undefined;

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  import("@sentry/nextjs")
    .then((S) => {
      S.init({ dsn, environment: sentryEnvironment(), tracesSampleRate: 0.1, dataCollection: SENTRY_DATA });
      sentry = S;
    })
    .catch(() => {});
}

export function onRouterTransitionStart(...args: Parameters<SentryModule["captureRouterTransitionStart"]>) {
  sentry?.captureRouterTransitionStart(...args);
}
