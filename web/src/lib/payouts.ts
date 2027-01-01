import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { hasEnded } from "./format";
import { isVerifiedOrganizer } from "./auth";
import { earlyRelease } from "./pricing";

/**
 * What Look4Event owes each organizer.
 *
 *   earned     = paid orders minus Look4Event's service fee (the full ticket price), except old sales
 *                Paystack already split to the organizer
 *   clawback   = refunds of those old split sales (the organizer got the money, Look4Event paid the refund)
 *   paid out   = payout requests (requested or paid) + payouts recorded by admins; declined requests don't count
 *   balance    = earned - clawback - paid out              (negative: the organizer owes Look4Event)
 *   locked     = money from events that haven't ended that can't be withdrawn yet: for verified organizers
 *                the 30% left after EARLY_RELEASE_PERCENT, for everyone else all of it (it stays put in case
 *                the event is cancelled and refunded)
 *   available  = balance - locked (never below zero)
 */
export type Balance = {
  organizerId: string;
  grossKobo: number; // what buyers paid (service fees included)
  feeKobo: number; // Look4Event's service fees in that
  splitKobo: number; // old sales paid straight to the organizer by Paystack
  earnedKobo: number; // owed through withdrawals and payouts
  upcomingKobo: number; // part of earned from events that haven't ended yet
  verified: boolean; // verified organizers can withdraw part of upcomingKobo early
  earlyKobo: number; // part of upcomingKobo that can be withdrawn before the events end
  lockedKobo: number; // part of upcomingKobo that unlocks when the events end
  clawbackKobo: number;
  paidOutKobo: number; // completed or on the way
  pendingKobo: number; // payout requests an admin hasn't marked paid yet (part of paidOut)
  balanceKobo: number;
  availableKobo: number;
};

const empty = (organizerId: string): Balance => ({
  organizerId,
  grossKobo: 0,
  feeKobo: 0,
  splitKobo: 0,
  earnedKobo: 0,
  upcomingKobo: 0,
  verified: false,
  earlyKobo: 0,
  lockedKobo: 0,
  clawbackKobo: 0,
  paidOutKobo: 0,
  pendingKobo: 0,
  balanceKobo: 0,
  availableKobo: 0,
});

/** Payouts that count as money already given to the organizer. */
export const COUNTED_PAYOUT = ["SUCCESS", "PENDING"];

/** Balances for one organizer, or for every organizer with any sales or payouts. */
export async function balances(organizerId?: string, db: Prisma.TransactionClient = prisma): Promise<Balance[]> {
  const eventFilter = organizerId ? { event: { organizerId } } : {};
  const [paid, clawbacks, payouts] = await Promise.all([
    db.order.findMany({
      where: { status: "PAID", amountKobo: { gt: 0 }, ...eventFilter },
      select: {
        amountKobo: true,
        feeKobo: true,
        subaccountCode: true,
        event: { select: { organizerId: true, startsAt: true, endsAt: true } },
      },
    }),
    db.order.findMany({
      where: { status: { in: ["REFUND_PENDING", "REFUNDED"] }, subaccountCode: { not: null }, paidAt: { not: null }, ...eventFilter },
      select: { amountKobo: true, feeKobo: true, event: { select: { organizerId: true } } },
    }),
    db.payout.groupBy({
      by: ["organizerId", "status"],
      where: { status: { in: COUNTED_PAYOUT }, ...(organizerId ? { organizerId } : {}) },
      _sum: { amountKobo: true },
    }),
  ]);

  const map = new Map<string, Balance>();
  const get = (id: string) => map.get(id) ?? map.set(id, empty(id)).get(id)!;
  for (const o of paid) {
    const b = get(o.event.organizerId);
    const net = o.amountKobo - o.feeKobo;
    b.grossKobo += o.amountKobo;
    b.feeKobo += o.feeKobo;
    if (o.subaccountCode) {
      b.splitKobo += net;
    } else {
      b.earnedKobo += net;
      if (!hasEnded(o.event)) b.upcomingKobo += net;
    }
  }
  for (const o of clawbacks) get(o.event.organizerId).clawbackKobo += o.amountKobo - o.feeKobo;
  for (const p of payouts) {
    const b = get(p.organizerId);
    b.paidOutKobo += p._sum.amountKobo ?? 0;
    if (p.status === "PENDING") b.pendingKobo += p._sum.amountKobo ?? 0;
  }
  if (organizerId && !map.has(organizerId)) map.set(organizerId, empty(organizerId));
  const people = await db.user.findMany({
    where: { id: { in: [...map.keys()] } },
    select: { id: true, role: true, organizerVerifiedAt: true },
  });
  const verified = new Set(people.filter(isVerifiedOrganizer).map((p) => p.id));
  for (const b of map.values()) {
    b.verified = verified.has(b.organizerId);
    b.earlyKobo = b.verified ? earlyRelease(b.upcomingKobo) : 0;
    b.lockedKobo = b.upcomingKobo - b.earlyKobo;
    b.balanceKobo = b.earnedKobo - b.clawbackKobo - b.paidOutKobo;
    b.availableKobo = Math.max(0, b.balanceKobo - b.lockedKobo);
  }
  return [...map.values()];
}

/** What an organizer earned from each event (ticket prices, fees excluded), newest event first. */
export async function earningsByEvent(organizerId: string, take = 20) {
  const sums = await prisma.order.groupBy({
    by: ["eventId"],
    where: { status: "PAID", amountKobo: { gt: 0 }, subaccountCode: null, event: { organizerId } },
    _sum: { amountKobo: true, feeKobo: true, quantity: true },
  });
  if (!sums.length) return [];
  const events = await prisma.event.findMany({
    where: { id: { in: sums.map((s) => s.eventId) } },
    select: { id: true, title: true, startsAt: true, endsAt: true },
    orderBy: { startsAt: "desc" },
    take,
  });
  const byId = new Map(sums.map((s) => [s.eventId, s._sum]));
  return events.map((e) => {
    const s = byId.get(e.id)!;
    return { ...e, tickets: s.quantity ?? 0, earnedKobo: (s.amountKobo ?? 0) - (s.feeKobo ?? 0), ended: hasEnded(e) };
  });
}

export async function balanceFor(organizerId: string, db: Prisma.TransactionClient = prisma) {
  return (await balances(organizerId, db))[0];
}
