import { prisma } from "./db";
import { isAdmin, type SessionUser } from "./auth";

/**
 * Who may check guests in for an event: its organizer, any admin, or door staff the organizer added.
 * Returns how they're allowed ("owner" sees the full dashboard; "staff" only the scanner), or null.
 */
export async function scanAccess(user: SessionUser | null, eventId: string): Promise<"owner" | "staff" | null> {
  if (!user) return null;
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { organizerId: true } });
  if (!event) return null;
  if (event.organizerId === user.id || isAdmin(user)) return "owner";
  const staff = await prisma.eventStaff.findUnique({ where: { eventId_userId: { eventId, userId: user.id } }, select: { id: true } });
  return staff ? "staff" : null;
}

/** Events someone is door staff for that haven't long finished (for their scanner list). */
export function staffEvents(userId: string) {
  return prisma.event.findMany({
    where: {
      staff: { some: { userId } },
      cancelledAt: null,
      startsAt: { gte: new Date(Date.now() - 24 * 3600e3) },
    },
    orderBy: { startsAt: "asc" },
    include: { _count: { select: { tickets: { where: { voidedAt: null } } } }, organizer: { select: { name: true } } },
  });
}
