import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";

/**
 * One of your orders by payment reference: its status and tickets. The mobile app polls this after
 * Paystack's checkout closes. status: PENDING | PAID | FAILED | EXPIRED | REFUND_PENDING | REFUNDED
 */
export async function GET(_req: Request, { params }: { params: Promise<{ reference: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const { reference } = await params;
  const order = await prisma.order.findUnique({
    where: { reference },
    select: {
      reference: true,
      status: true,
      quantity: true,
      amountKobo: true,
      refundReason: true,
      expiresAt: true,
      userId: true,
      event: { select: { title: true, slug: true } },
      tickets: { select: { code: true, voidedAt: true } },
    },
  });
  if (!order || order.userId !== user.id) return jsonError("Order not found", 404);
  const { userId: _userId, ...rest } = order;
  return NextResponse.json({ order: rest });
}
