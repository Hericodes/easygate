import { headers } from "next/headers";
import { prisma } from "./db";

/**
 * Fixed-window rate limiting kept in Postgres, so every server instance shares the same counts.
 * hit() counts one attempt and says whether it's still allowed.
 */
export async function hit(key: string, limit: number, windowSeconds: number) {
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN now() + make_interval(secs => ${windowSeconds}) ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  const { count, resetAt } = rows[0];
  return { allowed: count <= limit, count, retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)) };
}

/** Forgets a key, e.g. failed logins after a successful one. */
export async function clear(key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/** The caller's IP address (Vercel sets x-forwarded-for; the first entry is the client). */
export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export class RateLimitError extends Error {
  constructor(public retryAfterSeconds: number, message?: string) {
    super(message ?? `Too many attempts. Try again in ${minutes(retryAfterSeconds)}.`);
  }
}

function minutes(s: number) {
  const m = Math.ceil(s / 60);
  return m <= 1 ? "a minute" : `${m} minutes`;
}

/** Throws RateLimitError (turned into a 429 by handleError) when a limit is passed. */
export async function enforce(key: string, limit: number, windowSeconds: number, message?: string) {
  const r = await hit(key, limit, windowSeconds);
  if (!r.allowed) throw new RateLimitError(r.retryAfterSeconds, message);
}
