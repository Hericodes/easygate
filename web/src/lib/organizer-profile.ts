import { prisma } from "./db";
import { upcomingWhere } from "./events";
import { publicCached } from "./public-cache";

// Saved copies, thrown away whenever the organiser, their events or their followers change (see public-cache.ts).
export const organizerById = publicCached(
  (id: string) =>
    prisma.user.findFirst({
      where: { id, role: { in: ["ORGANIZER", "ADMIN", "SUPER_ADMIN"] } },
      select: {
        id: true,
        name: true,
        bio: true,
        avatarUrl: true,
        createdAt: true,
        role: true,
        organizerVerifiedAt: true,
        _count: { select: { followers: true } },
        applications: { where: { status: "APPROVED" }, orderBy: { reviewedAt: "desc" }, take: 1, select: { orgName: true } },
      },
    }),
  "organizer",
);

export const organizerEvents = publicCached(
  (id: string) =>
    Promise.all([
      prisma.event.findMany({
        where: upcomingWhere({ organizerId: id }),
        orderBy: { startsAt: "asc" },
        take: 24,
        include: { ticketTypes: { select: { priceKobo: true, quantity: true, sold: true, held: true } } },
      }),
      prisma.event.count({ where: { organizerId: id, status: "APPROVED", cancelledAt: null, access: { not: "PRIVATE" } } }),
    ]),
  "organizerEvents",
);
