import type { Event, TicketType } from "@prisma/client";
import { feePaidKobo } from "./activation";
import { dailySales } from "./analytics";
import { publishesWithoutReview } from "./auth";
import { prisma } from "./db";
import { hasEnded } from "./format";
import { registrationState } from "./guests";
import { buyerPrice, guestLimit, hostingFeeKobo } from "./pricing";

/** Everything the organizer's page for one event shows: money, tickets, guests, and how much each tool is used. */
export async function eventOverview(event: Event & { ticketTypes: TicketType[] }) {
  const id = event.id;
  const online = event.access !== "PUBLIC";
  const now = new Date();
  const [owner, feePaid, guests, invitesOut, activeCodes, materials] = await Promise.all([
    // A verified organizer's event goes live once the free-event fee is paid; others go to review.
    prisma.user.findUnique({ where: { id: event.organizerId }, select: { role: true, organizerVerifiedAt: true } }),
    feePaidKobo(id),
    online ? prisma.registration.count({ where: { eventId: id, status: "CONFIRMED" } }) : 0,
    online ? prisma.eventInvite.count({ where: { eventId: id, kind: "PERSONAL", status: "ACTIVE" } }) : 0,
    online ? prisma.accessCode.count({ where: { eventId: id, active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }) : 0,
    online ? prisma.eventMaterial.count({ where: { eventId: id } }) : 0,
  ]);
  const [tickets, checkedIn, paid, refunds, days, staff, links, fromLinks, activePromoCodes] = await Promise.all([
    prisma.ticket.count({ where: { eventId: id, voidedAt: null } }),
    prisma.ticket.count({ where: { eventId: id, voidedAt: null, checkedInAt: { not: null } } }),
    prisma.order.aggregate({ where: { eventId: id, status: "PAID" }, _sum: { amountKobo: true, feeKobo: true }, _count: true }),
    prisma.order.count({ where: { eventId: id, status: { in: ["REFUND_PENDING", "REFUNDED"] } } }),
    dailySales(id),
    prisma.eventStaff.count({ where: { eventId: id } }),
    prisma.trackingLink.count({ where: { eventId: id } }),
    prisma.order.aggregate({ where: { eventId: id, status: "PAID", source: { not: null } }, _sum: { quantity: true } }),
    prisma.promoCode.count({ where: { eventId: id, active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }),
  ]);
  const grossKobo = paid._sum.amountKobo ?? 0;
  return {
    ended: hasEnded(event),
    liveAfterFee: publishesWithoutReview(owner),
    /** What the organizer still has to pay before the event goes to review (N500 public, by guest limit online). */
    feeDueKobo: Math.max(0, hostingFeeKobo(event.access, event.ticketTypes) - feePaid),
    guestLimit: guestLimit(event.ticketTypes),
    registration: registrationState(event, event.ticketTypes),
    hasPaidTickets: event.ticketTypes.some((t) => t.priceKobo > 0),
    tickets,
    checkedIn,
    paidOrders: paid._count,
    grossKobo,
    earningsKobo: grossKobo - (paid._sum.feeKobo ?? 0),
    refunds,
    days,
    staff,
    links,
    fromLinks: fromLinks._sum.quantity ?? 0,
    activePromoCodes,
    guests,
    invitesOut,
    activeCodes,
    materials,
  };
}

/** The event's page as the app gets it. */
export async function eventOverviewJson(event: Event & { ticketTypes: TicketType[] }) {
  return {
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      category: event.category,
      campus: event.campus,
      venue: event.venue,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      imageUrl: event.imageUrl,
      access: event.access,
      linkMode: event.linkMode,
      status: event.status,
      reviewNote: event.reviewNote,
      cancelledAt: event.cancelledAt,
      cancelReason: event.cancelReason,
      registrationClosesAt: event.registrationClosesAt,
      ticketTypes: event.ticketTypes.map((t) => ({
        id: t.id,
        name: t.name,
        priceKobo: t.priceKobo,
        buyerPriceKobo: buyerPrice(t.priceKobo),
        quantity: t.quantity,
        sold: t.sold,
        held: t.held,
      })),
    },
    ...(await eventOverview(event)),
  };
}
