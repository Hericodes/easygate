import crypto from "crypto";

/**
 * Tracking links: /go/<code> counts a click, remembers the code for that event in a cookie
 * for 7 days, then opens the event. A purchase within those days is credited to the link.
 */
export const REF_COOKIE = "l4e_ref";
const MAX_EVENTS = 10;

/** The remembered codes, by event id. Never throws on a bad cookie. */
export function readRefCookie(value: string | undefined): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].length <= 40),
    );
  } catch {
    return {};
  }
}

/** The cookie value after opening a link for `eventId` (newest wins; keeps the last few events). */
export function writeRefCookie(value: string | undefined, eventId: string, code: string) {
  const map = readRefCookie(value);
  delete map[eventId];
  const entries = [...Object.entries(map), [eventId, code] as [string, string]].slice(-MAX_EVENTS);
  return JSON.stringify(Object.fromEntries(entries));
}

/** A short code for a new link, e.g. "k7m2xq". */
export function newLinkCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
}
