import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { createOrder, releaseOrder } from "@/lib/tickets";
import { initializeTransaction, paystackEnabled } from "@/lib/paystack";
import { getOrderHistory } from "@/lib/order-history";
import { sendOrderReceipt } from "@/lib/notify";
import { later } from "@/lib/later";
import { REF_COOKIE, readRefCookie } from "@/lib/tracking";
import { enforce } from "@/lib/rate-limit";

/** The signed-in user's order history (used by the mobile app). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  return NextResponse.json(await getOrderHistory(user.id));
}

const schema = z.object({
  ticketTypeId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(10, "Max 10 tickets per order"),
  /** Tracking link code (the mobile app sends it; the website reads the cookie). */
  ref: z.string().trim().max(40).optional(),
});

/**
 * Starts a purchase and holds the seats for 15 minutes. Returns { redirectUrl } to send the buyer to:
 * - free tickets: straight to /tickets
 * - paid + Paystack configured: Paystack checkout
 * - paid + no Paystack key (dev only): the mock checkout page
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in to get tickets", 401);
    await enforce(`order:${user.id}`, 20, 600, "Too many orders in a short time. Wait a few minutes and try again.");

    const { ticketTypeId, quantity, ref } = schema.parse(await req.json());
    const { order, event, ticketType } = await createOrder({
      user,
      ticketTypeId,
      quantity,
      ref,
      refsByEvent: readRefCookie((await cookies()).get(REF_COOKIE)?.value),
    });

    if (order.amountKobo === 0) {
      later(() => sendOrderReceipt(order.id));
      return NextResponse.json({ redirectUrl: `/tickets?ref=${order.reference}`, reference: order.reference });
    }

    if (paystackEnabled()) {
      const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
      try {
        const tx = await initializeTransaction({
          email: user.email,
          amountKobo: order.amountKobo,
          reference: order.reference,
          callbackUrl: `${appUrl}/api/payments/verify`,
          metadata: { orderId: order.id, event: event.title, ticket: ticketType.name, quantity },
          split: order.subaccountCode ? { subaccountCode: order.subaccountCode, feeKobo: order.feeKobo } : undefined,
        });
        return NextResponse.json({ redirectUrl: tx.authorization_url, reference: order.reference });
      } catch (err) {
        // Paystack didn't start the payment: give the seats back straight away.
        await releaseOrder(order.reference);
        throw err;
      }
    }

    if (process.env.NODE_ENV === "production") {
      await releaseOrder(order.reference);
      return jsonError("Payments are not configured", 503);
    }
    return NextResponse.json({ redirectUrl: `/checkout/mock?reference=${order.reference}`, reference: order.reference });
  } catch (err) {
    return handleError(err);
  }
}
