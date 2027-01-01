import type { Event, TicketType } from "@prisma/client";
import { isVerifiedOrganizer, type SessionUser } from "./auth";
import { prisma } from "./db";
import { hasEnded } from "./format";
import { balanceFor } from "./payouts";
import { hostingFeeKobo, MIN_WITHDRAWAL_KOBO } from "./pricing";

const WEEK_MS = 7 * 24 * 3600e3;

/** An organizer's event with its sales, for the dashboard (website and app). */
export type DashboardEvent = Event & { ticketTypes: TicketType[]; sold: number; capacity: number; earnedKobo: number; soldThisWeek: number };

/** What an organizer who isn't verified yet has done about it; null once they're verified (admins always are). */
export async function verificationState(user: SessionUser) {
  if (isVerifiedOrganizer(user)) return null;
  const me = await prisma.user.findUnique({
    where: { id: user.id },
    select: { verificationRequestedAt: true, payoutAccount: { select: { id: true } } },
  });
  return { requested: Boolean(me?.verificationRequestedAt), hasBankAccount: Boolean(me?.payoutAccount) };
}

/**
 * The organizer's home: their events by stage (upcoming = live, review = not live yet, past = over or cancelled)
 * with what each sold and earned, their money, and the last 7 days.
 */
export async function organizerDashboard(user: SessionUser) {
  const weekAgo = new Date(Date.now() - WEEK_MS);
  const [verification, events, revenue, week, weekByEvent, balance] = await Promise.all([
    verificationState(user),
    prisma.event.findMany({ where: { organizerId: user.id }, include: { ticketTypes: true } }),
    prisma.order.groupBy({
      by: ["eventId"],
      where: { status: "PAID", event: { organizerId: user.id } },
      _sum: { amountKobo: true, feeKobo: true },
    }),
    prisma.order.aggregate({
      where: { status: "PAID", paidAt: { gte: weekAgo }, event: { organizerId: user.id } },
      _sum: { quantity: true, amountKobo: true, feeKobo: true },
    }),
    prisma.order.groupBy({
      by: ["eventId"],
      where: { status: "PAID", paidAt: { gte: weekAgo }, event: { organizerId: user.id } },
      _sum: { quantity: true },
    }),
    balanceFor(user.id),
  ]);

  // The organizer's share of each event: what buyers paid minus Look4Event's service fee.
  const earnedBy = new Map(revenue.map((r) => [r.eventId, (r._sum.amountKobo ?? 0) - (r._sum.feeKobo ?? 0)]));
  const soldThisWeek = new Map(weekByEvent.map((r) => [r.eventId, r._sum.quantity ?? 0]));
  const all: DashboardEvent[] = events.map((e) => ({
    ...e,
    sold: e.ticketTypes.reduce((n, t) => n + t.sold, 0),
    capacity: e.ticketTypes.reduce((n, t) => n + t.quantity, 0),
    earnedKobo: earnedBy.get(e.id) ?? 0,
    soldThisWeek: soldThisWeek.get(e.id) ?? 0,
  }));

  const isPast = (e: DashboardEvent) => Boolean(e.cancelledAt) || hasEnded(e);
  const byStart = (a: DashboardEvent, b: DashboardEvent) => a.startsAt.getTime() - b.startsAt.getTime();
  return {
    verification,
    upcoming: all.filter((e) => !isPast(e) && e.status === "APPROVED").sort(byStart),
    review: all.filter((e) => !isPast(e) && e.status !== "APPROVED").sort(byStart),
    past: all.filter(isPast).sort((a, b) => byStart(b, a)),
    balance,
    week: { tickets: week._sum.quantity ?? 0, earnedKobo: (week._sum.amountKobo ?? 0) - (week._sum.feeKobo ?? 0) },
    canWithdraw: balance.availableKobo >= MIN_WITHDRAWAL_KOBO,
  };
}

/** The dashboard as the app gets it: only what it shows. */
export function dashboardJson(d: Awaited<ReturnType<typeof organizerDashboard>>) {
  const event = (e: DashboardEvent) => ({
    id: e.id,
    slug: e.slug,
    title: e.title,
    category: e.category,
    venue: e.venue,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    imageUrl: e.imageUrl,
    access: e.access,
    status: e.status,
    reviewNote: e.reviewNote,
    cancelledAt: e.cancelledAt,
    sold: e.sold,
    capacity: e.capacity,
    earnedKobo: e.earnedKobo,
    soldThisWeek: e.soldThisWeek,
    /** What's due before an unpaid event goes live or to review. */
    hostingFeeKobo: e.status === "UNPAID" ? hostingFeeKobo(e.access, e.ticketTypes) : 0,
    ticketTypes: e.ticketTypes.map((t) => ({ priceKobo: t.priceKobo })),
  });
  return {
    verification: d.verification,
    upcoming: d.upcoming.map(event),
    review: d.review.map(event),
    past: d.past.map(event),
    balance: { availableKobo: d.balance.availableKobo, earnedKobo: d.balance.earnedKobo, lockedKobo: d.balance.lockedKobo },
    week: d.week,
    canWithdraw: d.canWithdraw,
  };
}
