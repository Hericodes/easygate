import crypto from "crypto";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";

const id = () => crypto.randomBytes(4).toString("hex");

/** Empties every table between tests. */
export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

/** `organizerVerified` defaults to true for organizers (as every organizer was before open hosting). */
export async function makeUser(
  over: { role?: string; verified?: boolean; name?: string; organizerVerified?: boolean } = {},
): Promise<SessionUser> {
  const role = over.role ?? "STUDENT";
  const u = await prisma.user.create({
    data: {
      name: over.name ?? `User ${id()}`,
      email: `${id()}@test.local`,
      role,
      emailVerifiedAt: over.verified === false ? null : new Date(),
      organizerVerifiedAt: role === "ORGANIZER" && over.organizerVerified !== false ? new Date() : null,
    },
  });
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    campus: u.campus,
    avatarUrl: u.avatarUrl,
    emailVerifiedAt: u.emailVerifiedAt,
    organizerVerifiedAt: u.organizerVerifiedAt,
  };
}

/** An approved event a week from now with one ticket type. */
export async function makeEvent(over: { quantity?: number; priceKobo?: number; maxPerUser?: number } = {}) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const event = await prisma.event.create({
    data: {
      slug: `event-${id()}`,
      title: "Test Night",
      description: "A test event",
      category: "PARTY",
      campus: "OOU",
      venue: "Main Hall",
      startsAt: new Date(Date.now() + 7 * 24 * 3600e3),
      status: "APPROVED",
      maxPerUser: over.maxPerUser ?? 10,
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Regular", priceKobo: over.priceKobo ?? 200_000, quantity: over.quantity ?? 10 } },
    },
    include: { ticketTypes: true },
  });
  return { event, ticketType: event.ticketTypes[0], organizer };
}

export const counts = (ticketTypeId: string) =>
  prisma.ticketType.findUniqueOrThrow({ where: { id: ticketTypeId }, select: { sold: true, held: true, quantity: true } });
