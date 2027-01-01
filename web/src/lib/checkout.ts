import { UserError } from "./api";
import { avenzEnabled, createAvenzPayment } from "./avenz";
import { money } from "./format";
import { siteUrl } from "./site";
import { releaseOrder } from "./tickets";

/**
 * Where to send the buyer to pay for a PENDING order: the Avenz hub's checkout, or the mock page in development.
 * If the payment can't be started, the seats are given back and a UserError says so.
 */
export async function startCheckout(input: {
  order: { id: string; reference: string; quantity: number; amountKobo: number; discountKobo: number };
  event: { title: string };
  ticketType: { name: string };
  user: { name: string; email: string };
  promo?: { code: string } | null;
}): Promise<string> {
  const { order, event, ticketType, user, promo } = input;
  if (avenzEnabled()) {
    try {
      const payment = await createAvenzPayment({
        reference: order.reference,
        amountKobo: order.amountKobo,
        description: event.title,
        details: [
          { label: "Ticket", value: `${order.quantity} × ${ticketType.name}` },
          ...(promo && order.discountKobo > 0 ? [{ label: "Promo code", value: `${promo.code}: ${money(order.discountKobo)} off` }] : []),
        ],
        customer: { name: user.name, email: user.email },
        returnUrl: `${siteUrl()}/api/payments/verify`,
        metadata: { orderId: order.id, event: event.title, ticket: ticketType.name, quantity: order.quantity },
      });
      return payment.checkout_url;
    } catch (err) {
      await releaseOrder(order.reference);
      console.error("ORDER PAYMENT START FAILED", err instanceof Error ? `${err.name}: ${err.message}` : err);
      throw new UserError("We couldn't start the payment. Nothing was charged; please try again.", 502);
    }
  }
  if (process.env.NODE_ENV === "production") {
    await releaseOrder(order.reference);
    throw new UserError("Payments are not configured", 503);
  }
  return `/checkout/mock?reference=${order.reference}`;
}
