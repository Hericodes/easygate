import { after } from "next/server";
import { revalidateTag, unstable_cache } from "next/cache";

/**
 * A short-lived saved copy of public event data (lists, event pages, organiser pages).
 *
 * Why: every page visit used to query the database, so bots and idle visitors kept the
 * database awake (and billed) all day. Saved copies let most of those visits skip it.
 *
 * Copies are thrown away as soon as anything they show changes: `db.ts` calls
 * `invalidatePublic()` after every write to events, ticket types, organisers and follows.
 * The TTL is only a safety net. Checkout, registration and anything personal never read
 * from here; they always ask the database.
 */
export const PUBLIC_TAG = "public-pages";
export const PUBLIC_TTL_SECONDS = 30 * 60;

/** How many times the saved copies were thrown away in this process (for tests and debugging). */
export const publicCacheStats = { invalidations: 0 };

const DATE_MARK = "\u0000date:";

/** JSON that keeps Date objects as Dates (Next's cache would turn them into strings). */
export function encode(value: unknown): string {
  return JSON.stringify(value, function (key, v) {
    const raw = (this as Record<string, unknown>)[key];
    return raw instanceof Date ? DATE_MARK + raw.toISOString() : v;
  });
}

export function decode<T>(text: string): T {
  return JSON.parse(text, (_key, v) => (typeof v === "string" && v.startsWith(DATE_MARK) ? new Date(v.slice(DATE_MARK.length)) : v));
}

/**
 * Wraps a read of public data in the shared cache. `key` must be unique per function;
 * the arguments are part of the cache key, so they must be plain JSON values.
 * Outside Next (tests, scripts) it simply calls `fn`.
 */
export function publicCached<A extends unknown[], R>(fn: (...args: A) => Promise<R>, key: string): (...args: A) => Promise<R> {
  const cached = unstable_cache(async (...args: A) => encode(await fn(...args)), ["public", key], {
    revalidate: PUBLIC_TTL_SECONDS,
    tags: [PUBLIC_TAG],
  });
  return async (...args: A) => {
    let text: string;
    try {
      text = await cached(...args);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Invariant: incrementalCache missing")) return fn(...args);
      throw err;
    }
    return decode<R>(text);
  };
}

/**
 * Throws the saved copies away. Called once straight away (so the next visit after an edit
 * sees it) and once more after the response is sent, which also catches writes made inside
 * a transaction that hadn't committed yet, and writes made while a page was rendering
 * (where Next doesn't allow it directly). Never throws.
 */
export function invalidatePublic() {
  publicCacheStats.invalidations++;
  try {
    revalidateTag(PUBLIC_TAG);
  } catch {
    // Not inside a request (tests, scripts), or during a render: the after() below covers it.
  }
  try {
    after(() => {
      try {
        revalidateTag(PUBLIC_TAG);
      } catch {
        // Nothing more we can do.
      }
    });
  } catch {
    // Not inside a request.
  }
}
