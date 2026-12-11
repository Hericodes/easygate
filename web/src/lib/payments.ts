import { fulfillOrder, refundOrder, type FulfilResult } from "./tickets";
import { sendOrderReceipt, sendRefundNotice } from "./notify";
import { later } from "./later";

/**
 * A payment has succeeded (Paystack redirect, webhook, or the dev mock): issue the tickets,
 * then email the receipt. If the tickets can't be issued (sold out, event cancelled), the money
 * is refunded automatically and the buyer is told.
 */
export async function confirmPayment(reference: string, paidAmountKobo?: number): Promise<FulfilResult> {
  const result = await fulfillOrder(reference, paidAmountKobo);
  if (result.ok && result.newlyPaid) {
    later(() => sendOrderReceipt(result.orderId));
  } else if (!result.ok && result.needsRefund && result.orderId) {
    const orderId = result.orderId;
    later(async () => {
      await refundOrder(orderId, result.reason === "cancelled" ? "The event was cancelled" : "Tickets sold out before your payment finished");
      await sendRefundNotice(orderId);
    });
  }
  return result;
}
