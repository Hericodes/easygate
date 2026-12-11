import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { releaseOrder } from "@/lib/tickets";
import { confirmPayment } from "@/lib/payments";
import { paystackEnabled } from "@/lib/paystack";

/** Development-only stand-in for Paystack when no secret key is set. */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production" || paystackEnabled()) {
    return jsonError("Not available", 404);
  }
  try {
    const user = await getCurrentUser();
    const { reference, succeed } = z
      .object({ reference: z.string(), succeed: z.boolean() })
      .parse(await req.json());
    const order = await prisma.order.findUnique({ where: { reference } });
    if (!order || order.userId !== user?.id) return jsonError("Order not found", 404);

    if (!succeed) {
      await releaseOrder(reference);
      return NextResponse.json({ redirectUrl: "/tickets?error=payment-failed" });
    }
    const result = await confirmPayment(reference, order.amountKobo);
    return NextResponse.json({
      redirectUrl: result.ok
        ? `/tickets?ref=${reference}`
        : `/tickets?error=${result.ok === false && result.reason === "cancelled" ? "event-cancelled" : "sold-out"}`,
    });
  } catch (err) {
    return handleError(err);
  }
}
