import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, isVerifiedOrganizer } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { eventCardJson } from "@/lib/app-json";
import { organizerById, organizerEvents } from "@/lib/organizer-profile";

/**
 * An organizer's public page, for the mobile app: the same as /organizers/:id on the website. Code-only events are
 * left out unless ?online=1, which app versions that can register guests send (1.2.0 on).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const online = new URL(req.url).searchParams.get("online") === "1";
  const organizer = await organizerById(id);
  if (!organizer) return jsonError("Organizer not found", 404);
  const [[events, hosted], user] = await Promise.all([organizerEvents(id), getCurrentUser()]);
  const following = user ? await prisma.follow.count({ where: { followerId: user.id, organizerId: id } }) : 0;
  const orgName = organizer.applications[0]?.orgName ?? null;
  return NextResponse.json({
    organizer: {
      id: organizer.id,
      name: organizer.name,
      orgName: orgName === organizer.name ? null : orgName,
      bio: organizer.bio,
      avatarUrl: organizer.avatarUrl,
      verified: isVerifiedOrganizer(organizer),
      since: organizer.createdAt,
      followers: organizer._count.followers,
      hosted,
    },
    events: events.filter((e) => online || e.access === "PUBLIC").map(eventCardJson),
    following: following > 0,
  });
}
