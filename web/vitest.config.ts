import path from "path";
import { defineConfig } from "vitest/config";

// Tests run against a throwaway in-memory Postgres (PGlite) on this port, never the .env database.
const TEST_DB = "postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable&connection_limit=1&pgbouncer=true";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    // One database connection is shared, so test files run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: TEST_DB,
      DATABASE_URL_UNPOOLED: TEST_DB,
      // Outside services off: mock payments, emails logged instead of sent.
      PAYSTACK_SECRET_KEY: "",
      RESEND_API_KEY: "",
      BLOB_READ_WRITE_TOKEN: "",
      SENTRY_DSN: "",
      PLATFORM_FEE_PERCENT: "0",
      AUTH_SECRET: "test-secret-test-secret-test-secret",
    },
  },
});
