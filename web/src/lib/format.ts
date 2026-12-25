// All events are at OOU, so dates and times always show in Nigerian time,
// whatever timezone the server runs in.
const TZ = "Africa/Lagos";

export const CATEGORIES = [
  {
    value: "PARTY",
    label: "Party",
    short: "Parties",
    gradient: "from-pink-500 to-purple-500",
    // Flat colours for generated covers, ticket images and share cards.
    hex: ["#9c3d1f", "#6e2a15"],
    tile: "bg-[#f3e1d6] text-[#9c3d1f]",
  },
  {
    value: "CONCERT",
    label: "Concert",
    short: "Concerts",
    gradient: "from-brand-600 to-purple-500",
    hex: ["#5310cf", "#2e0a6e"],
    tile: "bg-brand-50 text-brand-700",
  },
  {
    value: "CONFERENCE",
    label: "Talk",
    short: "Talks",
    gradient: "from-indigo-500 to-sky-500",
    hex: ["#1e4d3a", "#123024"],
    tile: "bg-[#dfe9e2] text-pine",
  },
  {
    value: "SPORTS",
    label: "Sports",
    short: "Sports",
    gradient: "from-emerald-500 to-sky-500",
    hex: ["#2b4a6f", "#1a2f47"],
    tile: "bg-[#dfe6ee] text-[#2b4a6f]",
  },
  {
    value: "RELIGIOUS",
    label: "Religious",
    short: "Religious",
    gradient: "from-amber-500 to-pink-500",
    hex: ["#a86b1f", "#6f4512"],
    tile: "bg-[#f3e6cf] text-[#8a5a17]",
  },
  {
    value: "OTHER",
    label: "Other",
    short: "Other",
    gradient: "from-brand-900 to-purple-500",
    hex: ["#3f382f", "#241f19"],
    tile: "bg-sand text-ink",
  },
] as const;

export function categoryMeta(value: string) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1];
}

export function categoryLabel(value: string) {
  return categoryMeta(value).label;
}

export function naira(kobo: number) {
  if (kobo === 0) return "Free";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(kobo / 100);
}

/** Like naira(), but shows ₦0 instead of "Free" (for totals and revenue). */
export function money(kobo: number) {
  return naira(kobo).replace("Free", "₦0");
}

export function eventDate(d: Date | string) {
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(d));
}

/** Pieces of a date: { day: "12", month: "Nov", weekday: "Wed", time: "8:00 pm", year: "2026" }. */
export function dateParts(d: Date | string) {
  const date = new Date(d);
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-NG", { timeZone: TZ, ...o }).format(date);
  return {
    day: f({ day: "numeric" }),
    month: f({ month: "short" }),
    weekday: f({ weekday: "short" }),
    time: f({ hour: "numeric", minute: "2-digit", hour12: true }),
    year: f({ year: "numeric" }),
  };
}

/** "Today", "Tomorrow" or "This week" (Nigerian time), otherwise null. */
export function soonLabel(d: Date | string) {
  const dayKey = (x: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(x);
  const target = new Date(d);
  const now = new Date();
  if (dayKey(target) === dayKey(now)) return "Today";
  if (dayKey(target) === dayKey(new Date(now.getTime() + 864e5))) return "Tomorrow";
  const diff = target.getTime() - now.getTime();
  if (diff > 0 && diff < 7 * 864e5) return "This week";
  return null;
}

/** "just now", "5m ago", "3h ago", "2d ago", or a date. */
export function timeAgo(d: Date | string) {
  const diff = Date.now() - new Date(d).getTime();
  if (diff < 60e3) return "just now";
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)}m ago`;
  if (diff < 864e5) return `${Math.floor(diff / 3600e3)}h ago`;
  if (diff < 7 * 864e5) return `${Math.floor(diff / 864e5)}d ago`;
  const p = dateParts(d);
  return `${p.day} ${p.month}`;
}

/** Tickets still on sale for one ticket type (seats held by people paying right now don't count). */
export function ticketsLeft(t: { quantity: number; sold: number; held?: number }) {
  return Math.max(0, t.quantity - t.sold - (t.held ?? 0));
}

/** Ticket availability across all of an event's ticket types. */
export function availability(ticketTypes: readonly { quantity: number; sold: number; held?: number }[]) {
  const capacity = ticketTypes.reduce((n, t) => n + t.quantity, 0);
  const left = ticketTypes.reduce((n, t) => n + ticketsLeft(t), 0);
  const soldOut = left <= 0;
  return { capacity, left, soldOut, sellingFast: !soldOut && (left <= 20 || left / capacity <= 0.2) };
}

/**
 * Cheapest ticket price, in kobo, as the organizer set it (0 = free). Listings show this round price; the service
 * fee is shown next to each ticket and added at checkout.
 */
export function lowestPrice(ticketTypes: readonly { priceKobo: number }[]) {
  return ticketTypes.length ? Math.min(...ticketTypes.map((t) => t.priceKobo)) : 0;
}

/** The longest an event can run. Longer end times (typos like the wrong month) count as this. */
export const MAX_EVENT_DAYS = 7;
/** How long older events saved without an end time are taken to last. */
export const DEFAULT_EVENT_HOURS = 6;

/**
 * When an event is over, in ms: its end time, but never more than MAX_EVENT_DAYS after it starts;
 * DEFAULT_EVENT_HOURS after it starts if it has no end time (older events; new ones must have one).
 */
export function eventEndMs(event: { startsAt: Date | string; endsAt?: Date | string | null }) {
  const start = new Date(event.startsAt).getTime();
  if (!event.endsAt) return start + DEFAULT_EVENT_HOURS * 3600e3;
  return Math.min(new Date(event.endsAt).getTime(), start + MAX_EVENT_DAYS * 864e5);
}

/** True once an event is over (see eventEndMs). */
export function hasEnded(event: { startsAt: Date; endsAt: Date | null }) {
  return Date.now() > eventEndMs(event);
}

/** Why an event's start and end times aren't allowed, or null if they're fine. */
export function eventTimesProblem(startsAt: Date, endsAt: Date) {
  if (endsAt <= startsAt) return "The event must end after it starts";
  if (endsAt.getTime() - startsAt.getTime() > MAX_EVENT_DAYS * 864e5) {
    return `An event can run for at most ${MAX_EVENT_DAYS} days. Check the end date.`;
  }
  return null;
}

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 50) +
    "-" +
    Math.random().toString(36).slice(2, 7)
  );
}

/** A date as a Lagos wall-clock time for datetime-local inputs: "2026-12-24T20:00". */
export function toLagosInput(d: Date | null | undefined) {
  if (!d) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
