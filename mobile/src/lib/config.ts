/**
 * Where the Look4Event API lives. Set EXPO_PUBLIC_API_URL in mobile/.env.
 * On a phone, "localhost" is the phone itself: use your computer's LAN address instead,
 * e.g. http://192.168.1.20:3000 (both on the same Wi-Fi).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Turns a path from the API (e.g. /api/images/abc) into a full URL. Outside links are left alone. */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Most tickets in one order (the API rejects more). */
export const MAX_PER_ORDER = 10;
