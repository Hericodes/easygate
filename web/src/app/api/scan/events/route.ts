import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { staffEvents } from "@/lib/staff";

/** Events you can scan tickets for now: your own (organizers) and those you're door staff for. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const [own, staffing] = await Promise.all([
    isOrganizer(user)
      ? prisma.event.findMany({
          where: { organizerId: user.id, status: "APPROVED", cancelledAt: null, startsAt: { gte: new Date(Date.now() - 24 * 3600e3) } },
          orderBy: { startsAt: "asc" },
          select: { id: true, title: true, venue: true, startsAt: true, imageUrl: true },
        })
      : Promise.resolve([]),
    staffEvents(user.id),
  ]);
  return NextResponse.json({
    events: [
      ...own.map((e) => ({ ...e, role: "owner" as const })),
      ...staffing.map((e) => ({ id: e.id, title: e.title, venue: e.venue, startsAt: e.startsAt, imageUrl: e.imageUrl, role: "staff" as const })),
    ],
  });
}
