import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { eventPageJson } from "@/lib/app-json";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { cachedEventPage } from "@/lib/events";
import { findForAccount } from "@/lib/find-ticket";
import { guestRegistration } from "@/lib/guest-orders";

/**
 * One event for the phone app, with the same rules as its page on the website: events waiting for review and
 * private events only open for their organizer and admins. `mine`: what the signed-in caller has for it.
 * `registration`: whether guests can register for a code-only event, and the places left.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [event, user] = await Promise.all([cachedEventPage(slug), getCurrentUser()]);
  if (!event || !event.published) return jsonError("Event not found", 404);
  const live = event.status === "APPROVED";
  const canManage = Boolean(user && (event.organizerId === user.id || isAdmin(user)));
  // Guests of a private event see it through their invite link (/api/invites/:token).
  if ((!live || event.access === "PRIVATE") && !canManage) return jsonError("Event not found", 404);

  const [saved, following, mine, registration] = await Promise.all([
    user ? prisma.savedEvent.count({ where: { userId: user.id, eventId: event.id } }) : 0,
    user ? prisma.follow.count({ where: { followerId: user.id, organizerId: event.organizerId } }) : 0,
    user && live && event.access !== "PRIVATE" ? findForAccount(event.id, user) : null,
    live && event.access === "CODE" ? guestRegistration(event, user) : null,
  ]);
  return NextResponse.json(
    {
      event: eventPageJson(event),
      saved: saved > 0,
      following: following > 0,
      canManage,
      /** Not public yet: only its organizer and admins see this. */
      review: live ? null : { status: event.status, note: event.reviewNote },
      mine,
      registration,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
