import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export type EventFilters = { q?: string; campus?: string; category?: string; organizerId?: string };

export const PAGE_SIZE = 24;

/** Public events that haven't ended: approved, published, not cancelled. */
export function upcomingWhere(f: EventFilters): Prisma.EventWhereInput {
  return {
    published: true,
    status: "APPROVED",
    cancelledAt: null,
    startsAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
    ...(f.campus ? { campus: f.campus } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.organizerId ? { organizerId: f.organizerId } : {}),
    ...(f.q
      ? {
          // Postgres matching is case-sensitive by default; "afro" should find "Afrobeats".
          OR: [
            { title: { contains: f.q, mode: "insensitive" } },
            { venue: { contains: f.q, mode: "insensitive" } },
            { description: { contains: f.q, mode: "insensitive" } },
          ],
        }
      : {}),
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

export function countUpcomingEvents(f: EventFilters) {
  return prisma.event.count({ where: upcomingWhere(f) });
}
