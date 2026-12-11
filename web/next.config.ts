import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  // Lets phones on the same Wi-Fi open the dev server (http://<this PC's IP>:3000).
  allowedDevOrigins: ["192.168.252.91", "192.168.56.1"],
};

// Sentry is only wired in when a DSN is set. With SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT too,
// source maps are uploaded on each build so stack traces show the real code.
const sentryOn = Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);

export default sentryOn
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      silent: !process.env.CI,
      widenClientFileUpload: true,
    })
  : nextConfig;
