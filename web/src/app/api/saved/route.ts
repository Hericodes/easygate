import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { eventCardJson } from "@/lib/app-json";

/** Your saved events (upcoming first) and the organizers you follow. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const [saved, following] = await Promise.all([
    prisma.savedEvent.findMany({
      where: { userId: user.id, event: { status: "APPROVED", published: true, cancelledAt: null } },
      orderBy: { event: { startsAt: "asc" } },
      include: { event: { include: { ticketTypes: { select: { priceKobo: true, quantity: true, sold: true, held: true } } } } },
    }),
    prisma.follow.findMany({
      where: { followerId: user.id },
      select: { organizer: { select: { id: true, name: true, avatarUrl: true } } },
    }),
  ]);
  return NextResponse.json({ events: saved.map((s) => eventCardJson(s.event)), following: following.map((f) => f.organizer) });
}
