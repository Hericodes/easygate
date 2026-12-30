import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { enforce } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { deliverGuestEmails, guestEmailSummary, materialsNotice, queueForAllGuests, retryGuestEmails } from "@/lib/guest-emails";

async function load(id: string) {
  const user = await getCurrentUser();
  const event = await loadManagedEvent(id, user);
  if (event.access === "PUBLIC") throw new UserError("Guest emails are for private and code-only events", 400);
  return { user: user!, event };
}

const noStore = { "Cache-Control": "private, no-store" };

/** How the event's guest emails are going: totals and any that failed. Organizer or admin only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await load(id);
    return NextResponse.json(await guestEmailSummary(id), { headers: noStore });
  } catch (err) {
    return handleError(err);
  }
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry"), id: z.string().max(40).optional() }),
  z.object({ action: z.literal("materials") }),
]);

/**
 * `retry`: send failed emails again (one, or all of them).
 * `materials`: email every guest that there's something new on their guest page (at most every 15 minutes).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, event } = await load(id);
    const input = body.parse(await req.json());
    if (input.action === "retry") {
      await enforce(`guest-email-retry:${id}`, 20, 3600, "Too many tries. Wait a while, then try again.");
      const result = await retryGuestEmails(id, input.id);
      return NextResponse.json({ ...result, summary: await guestEmailSummary(id) }, { headers: noStore });
    }

    if (event.cancelledAt) throw new UserError("This event is cancelled");
    const notice = await materialsNotice(id);
    if (!notice.open) throw new UserError("Nothing is open to guests yet. Add something, or wait until it opens, then email them.");
    if (!(await prisma.registration.count({ where: { eventId: id, status: "CONFIRMED" } }))) throw new UserError("No one has registered yet");
    await enforce(`materials-email:${id}`, 1, 15 * 60, "Guests were emailed a few minutes ago. You can email them again in 15 minutes.");
    const guests = await queueForAllGuests(id, "MATERIALS", { titles: notice.titles, more: notice.more, afterEnd: notice.afterEnd });
    await audit({
      actorId: user.id,
      action: "GUESTS_EMAILED",
      targetType: "EVENT",
      targetId: id,
      summary: `Emailed ${guests} guest${guests === 1 ? "" : "s"} of ${event.title} about new materials`,
    });
    const result = await deliverGuestEmails({ eventId: id, budgetMs: 25e3 });
    return NextResponse.json({ guests, ...result, summary: await guestEmailSummary(id) }, { headers: noStore });
  } catch (err) {
    return handleError(err);
  }
}
