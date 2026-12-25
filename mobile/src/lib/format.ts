/**
 * Formatting that matches the website (web/src/lib/format.ts).
 * Prices are in kobo. Every event is in Nigeria, so times always show in Lagos time (UTC+1, no
 * daylight saving). It's worked out by hand so it doesn't depend on the phone's timezone data.
 */

const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function withCommas(n: number) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** ₦2,500, or "Free" for 0. */
export function naira(kobo: number) {
  if (kobo === 0) return "Free";
  return `₦${withCommas(kobo / 100)}`;
}

/** Like naira(), but ₦0 instead of "Free" (for totals). */
export function money(kobo: number) {
  return `₦${withCommas(kobo / 100)}`;
}

/** Pieces of a date in Lagos time: { day: "12", month: "Nov", weekday: "Wed", time: "8:00 pm", year: "2026" }. */
export function dateParts(d: Date | string) {
  const lagos = new Date(new Date(d).getTime() + LAGOS_OFFSET_MS);
  const hours = lagos.getUTCHours();
  const minutes = String(lagos.getUTCMinutes()).padStart(2, "0");
  return {
    day: String(lagos.getUTCDate()),
    month: MONTHS[lagos.getUTCMonth()],
    weekday: WEEKDAYS[lagos.getUTCDay()],
    time: `${hours % 12 || 12}:${minutes} ${hours < 12 ? "am" : "pm"}`,
    year: String(lagos.getUTCFullYear()),
  };
}

/** "Sat 12 Dec, 8:00 pm" */
export function eventDate(d: Date | string) {
  const p = dateParts(d);
  return `${p.weekday} ${p.day} ${p.month}, ${p.time}`;
}

/** "12 Dec 2026" */
export function shortDate(d: Date | string) {
  const p = dateParts(d);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "8:00 pm" */
export function timeOnly(d: Date | string) {
  return dateParts(d).time;
}

function dayKey(d: Date) {
  const lagos = new Date(d.getTime() + LAGOS_OFFSET_MS);
  return `${lagos.getUTCFullYear()}-${lagos.getUTCMonth()}-${lagos.getUTCDate()}`;
}

/** "Today", "Tomorrow" or "This week" (Lagos time), otherwise null. */
export function soonLabel(d: Date | string) {
  const target = new Date(d);
  const now = new Date();
  if (dayKey(target) === dayKey(now)) return "Today";
  if (dayKey(target) === dayKey(new Date(now.getTime() + 864e5))) return "Tomorrow";
  const diff = target.getTime() - now.getTime();
  if (diff > 0 && diff < 7 * 864e5) return "This week";
  return null;
}

type Seats = { quantity: number; sold: number; held?: number };

/** Tickets still on sale for one ticket type (seats held by people paying right now don't count). */
export function ticketsLeft(t: Seats) {
  return Math.max(0, t.quantity - t.sold - (t.held ?? 0));
}

export function availability(ticketTypes: readonly Seats[]) {
  const capacity = ticketTypes.reduce((n, t) => n + t.quantity, 0);
  const left = ticketTypes.reduce((n, t) => n + ticketsLeft(t), 0);
  const soldOut = left <= 0;
  return { capacity, left, soldOut, sellingFast: !soldOut && (left <= 20 || left / Math.max(capacity, 1) <= 0.2) };
}

/**
 * Cheapest ticket price, in kobo, as the organizer set it (0 = free). Listings show this round price; the service
 * fee is shown next to each ticket and added at checkout.
 */
export function lowestPrice(ticketTypes: readonly { priceKobo: number }[]) {
  return ticketTypes.length ? Math.min(...ticketTypes.map((t) => t.priceKobo)) : 0;
}

/**
 * True once an event is over: at its end time, but never more than 7 days after it starts (the same rule
 * as the website); 6 hours after it starts if it has no end time.
 */
export function hasEnded(event: { startsAt: string; endsAt?: string | null }) {
  const start = new Date(event.startsAt).getTime();
  const end = event.endsAt ? Math.min(new Date(event.endsAt).getTime(), start + 7 * 864e5) : start + 6 * 3600e3;
  return Date.now() > end;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
