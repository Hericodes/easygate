import { NextResponse } from "next/server";
import { isAllFree } from "@/lib/pricing";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin, isOrganizer, publishesWithoutReview } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { listUpcomingEvents } from "@/lib/events";
import { eventTimesProblem, slugify } from "@/lib/format";
import { DEFAULT_CAMPUS, isCampus } from "@/lib/campus";
import { ownsFlyer } from "@/lib/images";
import { eventInput, toKobo } from "@/lib/event-input";
import { audit } from "@/lib/audit";
import { later } from "@/lib/later";
import { sendEventReviewed } from "@/lib/notify";

/** Upcoming events. ?q=&category=&campus=&cursor= (cursor = nextCursor from the previous page). */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const { events, nextCursor } = await listUpcomingEvents(
    {
      q: sp.get("q") ?? undefined,
      campus: sp.get("campus") ?? undefined,
      category: sp.get("category") ?? undefined,
    },
    { cursor: sp.get("cursor") ?? undefined, take: Number(sp.get("take")) || undefined },
  );
  return NextResponse.json({ events, nextCursor });
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    if (!isOrganizer(user)) return jsonError("Start hosting first at /organizers/apply (it takes a minute)", 403);

    const data = eventInput.parse(await req.json());
    if (data.startsAt < new Date()) return jsonError("Event must start in the future");
    const timesProblem = eventTimesProblem(data.startsAt, data.endsAt);
    if (timesProblem) return jsonError(timesProblem);
    if (data.imageUrl && !(await ownsFlyer(user.id, data.imageUrl))) {
      return jsonError("Upload the flyer again, then submit");
    }
    const campus = data.campus && isCampus(data.campus) ? data.campus : (isCampus(user.campus) ? user.campus : DEFAULT_CAMPUS);
    const admin = isAdmin(user);
    // Admins' and verified organizers' events go live at once; everyone else's wait for an admin.
    const skipsReview = publishesWithoutReview(user);
    const ticketTypes = data.ticketTypes.map((t) => ({ name: t.name, priceKobo: toKobo(t.priceNaira), quantity: t.quantity }));
    // An all-free event waits for the organizer's N500 submission fee first, verified or not (admins don't pay).
    const needsActivation = !admin && isAllFree(ticketTypes);
    const live = skipsReview && !needsActivation;

    const event = await prisma.event.create({
      data: {
        slug: slugify(data.title),
        title: data.title,
        description: data.description,
        category: data.category,
        campus,
        venue: data.venue,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        imageUrl: data.imageUrl || null,
        maxPerUser: data.maxPerUser ?? 10,
        organizerId: user.id,
        status: needsActivation ? "UNPAID" : live ? "APPROVED" : "PENDING",
        reviewedAt: live ? new Date() : null,
        ticketTypes: { create: ticketTypes },
      },
    });
    if (live) {
      await audit({
        actorId: user.id,
        action: "EVENT_PUBLISHED",
        targetType: "EVENT",
        targetId: event.id,
        summary: `Published ${event.title} (${admin ? "admin" : "verified organizer"}, no review)`,
      });
      later(() => sendEventReviewed(event.id));
    }
    return NextResponse.json({ event, needsActivation });
  } catch (err) {
    return handleError(err);
  }
}
