import { fulfillOrder, markRefunded, markRefundFailed, refundKey, refundOrder, releaseOrder, type FulfilResult } from "./tickets";
import { sendOrderReceipt, sendRefundNotice } from "./notify";
import { sendGuestConfirmation } from "./guest-emails";
import { later } from "./later";
import { prisma } from "./db";
import { confirmActivation, failActivation, isActivationReference, type ActivationResult } from "./activation";
import { avenzEnabled, getAvenzPayment, listAvenzRefunds } from "./avenz";

/**
 * A payment has succeeded (hub webhook, the buyer coming back, or the dev mock): issue the tickets, then email the
 * receipt. If the tickets can't be issued (sold out, event cancelled), the money is refunded automatically and the
 * buyer is told.
 */
export async function confirmPayment(reference: string, paidAmountKobo?: number): Promise<FulfilResult> {
  const result = await fulfillOrder(reference, paidAmountKobo);
  if (result.ok && result.newlyPaid) {
    later(async () => {
      // A paid place at a private or code-only event: one email with the guest page and what they paid.
      const reg = await prisma.registration.findUnique({ where: { orderId: result.orderId }, select: { id: true } });
      await (reg ? sendGuestConfirmation(reg.id) : sendOrderReceipt(result.orderId));
    });
  } else if (!result.ok && result.needsRefund && result.orderId) {
    const orderId = result.orderId;
    later(async () => {
      await refundOrder(orderId, result.reason === "cancelled" ? "The event was cancelled" : "Tickets sold out before your payment finished");
      await sendRefundNotice(orderId);
    });
  }
  return result;
}

export type SyncOutcome =
  | { kind: "paid"; result: FulfilResult | ActivationResult }
  | { kind: "failed" }
  | { kind: "pending" }
  | { kind: "refunded" }
  | { kind: "unknown" };

/**
 * Brings one of our payments (a ticket order, or an L4E_ACT_ free-event fee) in line with the Avenz hub's record,
 * the only source of truth. Safe to call any number of times, from the webhook and from the buyer's return.
 * `gaveUp`: the buyer came back without paying, so a payment the hub still has as PENDING frees its seats now
 * (if they pay after all, the hub's webhook still issues the tickets, or refunds when the seats are gone).
 */
export async function syncPayment(reference: string, { gaveUp = false } = {}): Promise<SyncOutcome> {
  const hub = await getAvenzPayment(reference);
  if (!hub) return { kind: "unknown" };
  const activation = isActivationReference(reference);

  if (hub.status === "SUCCESS") {
    return { kind: "paid", result: activation ? await confirmActivation(reference, hub.amount) : await confirmPayment(reference, hub.amount) };
  }
  if (hub.status === "FAILED" || (gaveUp && hub.status === "PENDING")) {
    if (activation) await failActivation(reference);
    else await releaseOrder(reference);
    return { kind: hub.status === "FAILED" ? "failed" : "pending" };
  }
  if (hub.status === "REFUNDED") {
    // Refunded in full at the hub (because we asked, or by Avenz Lab from its admin).
    if (!activation) await markRefunded(reference);
    return { kind: "refunded" };
  }
  return { kind: "pending" };
}

/**
 * Daily: refunds the hub was asked for over an hour ago and hasn't confirmed (in case a webhook went missing) are
 * checked with the hub. Fully refunded ones are closed; failed ones go back to "Retry refund" (the next run retries
 * them); the rest are still on their way.
 */
export async function reconcileHubRefunds(limit = 50) {
  if (!avenzEnabled()) return { checked: 0, refunded: 0, failed: 0 };
  const waiting = await prisma.order.findMany({
    where: { status: "REFUND_PENDING", refundRequestedAt: { lt: new Date(Date.now() - 3600e3) } },
    orderBy: { refundRequestedAt: "asc" },
    take: limit,
    select: { reference: true, refundRequestedAt: true },
  });
  let refunded = 0;
  let failed = 0;
  for (const o of waiting) {
    try {
      if ((await syncPayment(o.reference)).kind === "refunded") {
        refunded++;
        continue;
      }
      const key = refundKey(o.reference, o.refundRequestedAt!);
      const mine = (await listAvenzRefunds(o.reference)).find((r) => r.refund_key === key);
      // Failed at the hub, or the request never reached it: ask again on the next run.
      if (!mine || mine.status === "FAILED") {
        await markRefundFailed(o.reference, key);
        failed++;
      }
    } catch (err) {
      console.error("Couldn't check refund with the hub", o.reference, err);
    }
  }
  return { checked: waiting.length, refunded, failed };
}
