import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { publicCached } from "@/lib/public-cache";

// A saved copy, thrown away whenever the event changes (see public-cache.ts).
const eventForApp = publicCached(
  (slug: string) =>
    prisma.event.findUnique({
      where: { slug },
      include: {
        ticketTypes: true,
        organizer: { select: { name: true } },
      },
    }),
  "appEvent",
);

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await eventForApp(slug);
  // Private events are only reachable through an invite link.
  if (!event || !event.published || event.status !== "APPROVED" || event.access === "PRIVATE") return jsonError("Event not found", 404);
  // For a signed-in caller: whether they saved the event and follow its organizer.
  const user = await getCurrentUser();
  const [saved, following] = user
    ? await Promise.all([
        prisma.savedEvent.count({ where: { userId: user.id, eventId: event.id } }),
        prisma.follow.count({ where: { followerId: user.id, organizerId: event.organizerId } }),
      ])
    : [0, 0];
  return NextResponse.json({ event, saved: saved > 0, following: following > 0 });
}
