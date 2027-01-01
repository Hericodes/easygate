import { prisma } from "./db";
import { isOrganizer } from "./auth";
import { notEndedWhere } from "./events";

/** The numbers and shortcuts on someone's profile, for the website's page and the app. */
export async function accountOverview(user: { id: string; role: string }) {
  // A ticket is "upcoming" until its event ends (same rule as every other list).
  const upcomingWhere = { userId: user.id, checkedInAt: null, voidedAt: null, event: notEndedWhere() };
  const organizer = isOrganizer(user);
  const [me, paid, upcoming, attended, nextTicket, hosted, application, savedCount, doorDuty] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { createdAt: true } }),
    prisma.order.aggregate({ where: { userId: user.id, status: "PAID" }, _sum: { amountKobo: true, quantity: true } }),
    prisma.ticket.count({ where: upcomingWhere }),
    prisma.ticket.findMany({ where: { userId: user.id, checkedInAt: { not: null } }, distinct: ["eventId"], select: { eventId: true } }),
    prisma.ticket.findFirst({
      where: upcomingWhere,
      orderBy: { event: { startsAt: "asc" } },
      select: {
        code: true,
        ticketType: { select: { name: true } },
        event: { select: { title: true, venue: true, startsAt: true, category: true, imageUrl: true } },
      },
    }),
    organizer ? prisma.event.count({ where: { organizerId: user.id } }) : Promise.resolve(0),
    organizer
      ? Promise.resolve(null)
      : prisma.organizerApplication.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { status: true } }),
    prisma.savedEvent.count({ where: { userId: user.id } }),
    prisma.eventStaff.count({
      where: { userId: user.id, event: { cancelledAt: null, startsAt: { gte: new Date(Date.now() - 24 * 3600e3) } } },
    }),
  ]);
  return {
    joinedAt: me.createdAt,
    stats: {
      ticketsBought: paid._sum.quantity ?? 0,
      upcoming,
      eventsAttended: attended.length,
      totalSpentKobo: paid._sum.amountKobo ?? 0,
    },
    nextTicket,
    /** Events created (organizers only). */
    hosted,
    /** An older-style application still waiting for an admin. */
    applicationPending: application?.status === "PENDING",
    savedCount,
    doorDuty,
  };
}
