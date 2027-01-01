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

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "December 2026" */
export function monthYear(d: Date | string) {
  const p = dateParts(d);
  return `${LONG_MONTHS[MONTHS.indexOf(p.month)]} ${p.year}`;
}

/** "just now", "5m ago", "3h ago", "2d ago", then "12 Nov". */
export function timeAgo(d: Date | string) {
  const diff = Date.now() - new Date(d).getTime();
  if (diff < 60e3) return "just now";
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)}m ago`;
  if (diff < 864e5) return `${Math.floor(diff / 3600e3)}h ago`;
  if (diff < 7 * 864e5) return `${Math.floor(diff / 864e5)}d ago`;
  const p = dateParts(d);
  return `${p.day} ${p.month}`;
}

/** "8:00 pm" */
export function timeOnly(d: Date | string) {
  return dateParts(d).time;
}

function dayKey(d: Date) {
  const lagos = new Date(d.getTime() + LAGOS_OFFSET_MS);
  return `${lagos.getUTCFullYear()}-${lagos.getUTCMonth()}-${lagos.getUTCDate()}`;
}

/** A time on a day from now, in Lagos: lagosTime(1, 18) is tomorrow at 6 pm. */
export function lagosTime(daysAhead: number, hour: number) {
  const day = new Date(Date.now() + LAGOS_OFFSET_MS + daysAhead * 864e5);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour) - LAGOS_OFFSET_MS);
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

/** How many people have a ticket. */
export const goingCount = (ticketTypes: readonly { sold: number }[]) => ticketTypes.reduce((n, t) => n + t.sold, 0);

/** Longest an event can run, and how long one with no end time is taken to last (the same rules as the website). */
export const MAX_EVENT_DAYS = 7;
const DEFAULT_EVENT_HOURS = 6;

/** When an event is over, in milliseconds. */
export function endTime(event: { startsAt: string; endsAt?: string | null }) {
  const start = new Date(event.startsAt).getTime();
  return event.endsAt ? Math.min(new Date(event.endsAt).getTime(), start + MAX_EVENT_DAYS * 864e5) : start + DEFAULT_EVENT_HOURS * 3600e3;
}

/** Why an event's start and end times aren't allowed, or null if they're fine. */
export function eventTimesProblem(startsAt: Date, endsAt: Date) {
  if (endsAt <= startsAt) return "The event must end after it starts";
  if (endsAt.getTime() - startsAt.getTime() > MAX_EVENT_DAYS * 864e5) return `An event can run for at most ${MAX_EVENT_DAYS} days. Check the end date.`;
  return null;
}

/** "2 days 5 hours 30 min" */
export function duration(from: Date, to: Date) {
  const mins = Math.round((to.getTime() - from.getTime()) / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rest = mins % 60;
  return [days && plural(days, "day"), hours && plural(hours, "hour"), rest && `${rest} min`].filter(Boolean).join(" ");
}

export const hasEnded = (event: { startsAt: string; endsAt?: string | null }) => Date.now() > endTime(event);

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
