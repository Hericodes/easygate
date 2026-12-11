import { prisma } from "./db";

/**
 * What Look4Event owes each organizer.
 *
 *   earned   = paid orders, minus Look4Event's fee, that Paystack did NOT already split to the organizer
 *   clawback = refunds of orders that WERE split (the organizer got that money, Look4Event paid the refund)
 *   paid out = payouts recorded by admins
 *   balance  = earned - clawback - paid out      (negative: the organizer owes Look4Event)
 *
 * Orders split through a Paystack subaccount are settled by Paystack directly, so they're shown
 * as "paid by Paystack" and don't add to the balance.
 */
export type Balance = {
  organizerId: string;
  grossKobo: number; // ticket sales (paid orders)
  feeKobo: number; // Look4Event's share of those
  splitKobo: number; // paid straight to the organizer by Paystack
  earnedKobo: number; // owed through manual payouts
  clawbackKobo: number;
  paidOutKobo: number;
  balanceKobo: number;
};

const empty = (organizerId: string): Balance => ({
  organizerId,
  grossKobo: 0,
  feeKobo: 0,
  splitKobo: 0,
  earnedKobo: 0,
  clawbackKobo: 0,
  paidOutKobo: 0,
  balanceKobo: 0,
});

/** Balances for one organizer, or for every organizer with any sales or payouts. */
export async function balances(organizerId?: string): Promise<Balance[]> {
  const eventFilter = organizerId ? { event: { organizerId } } : {};
  const [paid, clawbacks, payouts] = await Promise.all([
    prisma.order.findMany({
      where: { status: "PAID", amountKobo: { gt: 0 }, ...eventFilter },
      select: { amountKobo: true, feeKobo: true, subaccountCode: true, event: { select: { organizerId: true } } },
    }),
    prisma.order.findMany({
      where: { status: { in: ["REFUND_PENDING", "REFUNDED"] }, subaccountCode: { not: null }, paidAt: { not: null }, ...eventFilter },
      select: { amountKobo: true, feeKobo: true, event: { select: { organizerId: true } } },
    }),
    prisma.payout.groupBy({
      by: ["organizerId"],
      where: organizerId ? { organizerId } : {},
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
    if (o.subaccountCode) b.splitKobo += net;
    else b.earnedKobo += net;
  }
  for (const o of clawbacks) get(o.event.organizerId).clawbackKobo += o.amountKobo - o.feeKobo;
  for (const p of payouts) get(p.organizerId).paidOutKobo += p._sum.amountKobo ?? 0;
  for (const b of map.values()) b.balanceKobo = b.earnedKobo - b.clawbackKobo - b.paidOutKobo;
  if (organizerId && !map.has(organizerId)) map.set(organizerId, empty(organizerId));
  return [...map.values()];
}

export async function balanceFor(organizerId: string) {
  return (await balances(organizerId))[0];
}
