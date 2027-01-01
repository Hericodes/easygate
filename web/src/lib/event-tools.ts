import type { Event, TicketType } from "@prisma/client";
import { feePaidKobo } from "./activation";
import { isAdmin, publishesWithoutReview, type SessionUser } from "./auth";
import { prisma } from "./db";
import { hasEnded } from "./format";
import { guestMaterials } from "./materials";
import { googleCalendarUrl } from "./calendar";
import { isAllFree } from "./pricing";
import { siteUrl } from "./site";

/** What an event's organizer tools show, shared by the website's pages and the app. Callers check access first. */

/** Everyone holding a ticket, newest first, with who has been checked in. */
export async function eventAttendees(eventId: string) {
  const rows = await prisma.ticket.findMany({
    where: { eventId },
    include: { user: { select: { name: true, email: true } }, ticketType: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const tickets = rows.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.user.name,
    email: t.user.email,
    ticketType: t.ticketType.name,
    checkedIn: Boolean(t.checkedInAt),
    voided: Boolean(t.voidedAt),
  }));
  const valid = tickets.filter((t) => !t.voided);
  return { tickets, valid: valid.length, checkedIn: valid.filter((t) => t.checkedIn).length };
}

/** Share links, oldest first, with the clicks, tickets and earnings (service fee left out) each one brought. */
export async function shareLinks(eventId: string) {
  const [links, sales] = await Promise.all([
    prisma.trackingLink.findMany({ where: { eventId }, orderBy: { createdAt: "asc" } }),
    prisma.order.groupBy({
      by: ["source"],
      where: { eventId, status: "PAID", source: { not: null } },
      _sum: { quantity: true, amountKobo: true, feeKobo: true },
      _count: true,
    }),
  ]);
  const bySource = new Map(sales.map((s) => [s.source, s]));
  return links.map((l) => {
    const s = bySource.get(l.code);
    return {
      id: l.id,
      code: l.code,
      label: l.label,
      clicks: l.clicks,
      url: shareLinkUrl(l.code),
      orders: s?._count ?? 0,
      tickets: s?._sum.quantity ?? 0,
      revenueKobo: (s?._sum.amountKobo ?? 0) - (s?._sum.feeKobo ?? 0),
    };
  });
}

export const shareLinkUrl = (code: string) => `${siteUrl()}/go/${code}`;

type EventWithTypes = Event & { ticketTypes: TicketType[] };

/** What the edit form needs beside the event itself: whether it can still change, its fees, and the meeting link. */
export async function eventEditInfo(event: EventWithTypes, user: SessionUser) {
  const [paid, info, guests] = await Promise.all([
    feePaidKobo(event.id),
    prisma.eventGuestInfo.findUnique({ where: { eventId: event.id }, select: { meetingUrl: true } }),
    prisma.registration.count({ where: { eventId: event.id, status: "CONFIRMED" } }),
  ]);
  return {
    locked: event.cancelledAt ? ("cancelled" as const) : hasEnded(event) ? ("ended" as const) : null,
    autoApprove: publishesWithoutReview(user),
    noFee: isAdmin(user),
    // Mirrors updateEvent: no fee if already paid, or if the event was free before (and isn't waiting for the fee).
    feeExempt: Boolean(event.activationPaidAt) || (isAllFree(event.ticketTypes) && event.status !== "UNPAID"),
    feePaidKobo: paid,
    meetingUrl: info?.meetingUrl ?? "",
    guests,
  };
}

/** A private or code-only event's guest page as a registered guest sees it now, with the organizer standing in for the guest. */
export async function guestPagePreview(event: EventWithTypes) {
  const [organizer, info, materials] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: event.organizerId }, select: { name: true, avatarUrl: true } }),
    prisma.eventGuestInfo.findUnique({ where: { eventId: event.id }, select: { meetingUrl: true } }),
    guestMaterials(event),
  ]);
  return {
    organizer,
    state: event.cancelledAt ? ("cancelled" as const) : hasEnded(event) ? ("ended" as const) : ("upcoming" as const),
    meetingUrl: info?.meetingUrl ?? null,
    calendarUrl: googleCalendarUrl(event, "Join from your guest page."),
    materials,
  };
}
