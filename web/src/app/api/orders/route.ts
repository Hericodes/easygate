import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { createOrder } from "@/lib/tickets";
import { startCheckout } from "@/lib/checkout";
import { getOrderHistory } from "@/lib/order-history";
import { canAskForRefund } from "@/lib/refund-requests";
import { sendOrderReceipt } from "@/lib/notify";
import { later } from "@/lib/later";
import { REF_COOKIE, readRefCookie } from "@/lib/tracking";
import { enforce } from "@/lib/rate-limit";

/** The signed-in user's order history (used by the mobile app). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const { orders, summary } = await getOrderHistory(user.id);
  return NextResponse.json({
    orders: orders.map((o) => ({ ...o, canAskForRefund: canAskForRefund(o).ok })),
    summary,
  });
}

const schema = z.object({
  ticketTypeId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(10, "Max 10 tickets per order"),
  /** Tracking link code (the mobile app sends it; the website reads the cookie). */
  ref: z.string().trim().max(40).optional(),
  /** The organizer's promo code, if the buyer has one. */
  promoCode: z.string().trim().max(30).optional(),
});

/**
 * Starts a purchase and holds the seats for 15 minutes. Returns { redirectUrl } to send the buyer to:
 * - free tickets: straight to /tickets
 * - paid + the Avenz hub configured: the hub's checkout (Avenz Lab takes the payment for Look4Event)
 * - paid + no hub (dev only): the mock checkout page
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in to get tickets", 401);
    await enforce(`order:${user.id}`, 20, 600, "Too many orders in a short time. Wait a few minutes and try again.");

    const { ticketTypeId, quantity, ref, promoCode } = schema.parse(await req.json());
    if (promoCode) await enforce(`promo:${user.id}`, 30, 600, "Too many promo code tries. Wait a few minutes and try again.");
    const { order, event, ticketType, promo } = await createOrder({
      user,
      ticketTypeId,
      quantity,
      ref,
      promoCode,
      refsByEvent: readRefCookie((await cookies()).get(REF_COOKIE)?.value),
    });

    if (order.amountKobo === 0) {
      later(() => sendOrderReceipt(order.id));
      return NextResponse.json({ redirectUrl: `/tickets?ref=${order.reference}`, reference: order.reference });
    }

    const redirectUrl = await startCheckout({ order, event, ticketType, user, promo });
    return NextResponse.json({ redirectUrl, reference: order.reference });
  } catch (err) {
    return handleError(err);
  }
}
