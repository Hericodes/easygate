import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { DEFAULT_EVENT_HOURS, MAX_EVENT_DAYS } from "./format";
import { publicCached } from "./public-cache";

/** `publicOnly`: leave out code-only events too (the app). Private events are never listed. */
export type EventFilters = { q?: string; campus?: string; category?: string; organizerId?: string; publicOnly?: boolean };

export const PAGE_SIZE = 24;

/**
 * Events that haven't ended, the same rule as hasEnded()/eventEndMs(): over at their end time but
 * never more than MAX_EVENT_DAYS after they start, or DEFAULT_EVENT_HOURS after they start if they have
 * no end time. Ended events drop out of every student list.
 */
export function notEndedWhere(now = Date.now()): Prisma.EventWhereInput {
  return {
    OR: [
      { endsAt: { gt: new Date(now) }, startsAt: { gt: new Date(now - MAX_EVENT_DAYS * 864e5) } },
      { endsAt: null, startsAt: { gt: new Date(now - DEFAULT_EVENT_HOURS * 3600e3) } },
    ],
  };
}

/** Listed events that haven't ended: approved, published, not cancelled, not private. */
export function upcomingWhere(f: EventFilters): Prisma.EventWhereInput {
  return {
    published: true,
    status: "APPROVED",
    cancelledAt: null,
    access: f.publicOnly ? "PUBLIC" : { not: "PRIVATE" },
    ...(f.campus ? { campus: f.campus } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.organizerId ? { organizerId: f.organizerId } : {}),
    AND: [
      notEndedWhere(),
      ...(f.q
        ? [
            {
              // Postgres matching is case-sensitive by default; "afro" should find "Afrobeats".
              OR: [
                { title: { contains: f.q, mode: "insensitive" as const } },
                { venue: { contains: f.q, mode: "insensitive" as const } },
                { description: { contains: f.q, mode: "insensitive" as const } },
              ],
            },
          ]
        : []),
    ],
  };
}

const cardInclude = {
  ticketTypes: { select: { priceKobo: true, quantity: true, sold: true, held: true } },
} satisfies Prisma.EventInclude;

/**
 * One page of upcoming events, soonest first. `cursor` is the id of the last event on the previous page.
 * Shared by the home page, the Explore page and GET /api/events.
 */
export async function listUpcomingEvents(f: EventFilters, opts: { cursor?: string; take?: number } = {}) {
  const take = Math.min(Math.max(opts.take ?? PAGE_SIZE, 1), 60);
  const rows = await prisma.event.findMany({
    where: upcomingWhere(f),
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    include: cardInclude,
    take: take + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > take;
  const events = hasMore ? rows.slice(0, take) : rows;
  return { events, nextCursor: hasMore ? events[events.length - 1].id : null };
}

const goingCount = (e: { ticketTypes: { sold: number }[] }) => e.ticketTypes.reduce((n, t) => n + t.sold, 0);

/**
 * The most popular events this week (most tickets taken), for the home page's rotating deck.
 * Tops up with the most popular later events when fewer than `take` are on this week.
 */
export async function topEvents(f: EventFilters, take = 3) {
  const week = new Date(Date.now() + 7 * 24 * 3600e3);
  const [thisWeek, later] = await Promise.all([
    prisma.event.findMany({ where: { ...upcomingWhere(f), startsAt: { lte: week } }, include: cardInclude, orderBy: { startsAt: "asc" }, take: 60 }),
    prisma.event.findMany({ where: { ...upcomingWhere(f), startsAt: { gt: week } }, include: cardInclude, orderBy: { startsAt: "asc" }, take: 30 }),
  ]);
  const rank = <T extends { startsAt: Date; ticketTypes: { sold: number }[] }>(list: T[]) =>
    [...list].sort((a, b) => goingCount(b) - goingCount(a) || a.startsAt.getTime() - b.startsAt.getTime());
  const top = [...rank(thisWeek), ...rank(later)].slice(0, take);
  return top.map((e) => ({ ...e, going: goingCount(e), thisWeek: e.startsAt <= week }));
}

export function countUpcomingEvents(f: EventFilters) {
  return prisma.event.count({ where: upcomingWhere(f) });
}

/*
 * Saved copies for public pages, so visits by bots and logged-out visitors don't wake the database
 * (see public-cache.ts: any write to events, ticket types, organisers or follows throws them away).
 * Only for showing events. Checkout, registration and anything personal read the database directly.
 */
export const cachedUpcomingEvents = publicCached(listUpcomingEvents, "upcomingEvents");
export const cachedTopEvents = publicCached(topEvents, "topEvents");
export const cachedCountUpcoming = publicCached(async (f: EventFilters) => countUpcomingEvents(f), "countUpcoming");

/** Everything the public event page shows about an event (any status; the page decides who may see it). */
export const cachedEventPage = publicCached(
  (slug: string) =>
    prisma.event.findUnique({
      where: { slug },
      include: {
        ticketTypes: { orderBy: { priceKobo: "asc" } },
        organizer: {
          select: { id: true, name: true, avatarUrl: true, role: true, organizerVerifiedAt: true, _count: { select: { followers: true } } },
        },
      },
    }),
  "eventPage",
);
