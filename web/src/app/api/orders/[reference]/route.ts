import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { guestPagePath } from "@/lib/guest-tokens";

/**
 * One of your orders by payment reference: its status and tickets. The mobile app polls this after
 * the checkout closes. status: PENDING | PAID | FAILED | EXPIRED | REFUND_PENDING | REFUNDED
 * A paid place at a private or code-only event has a guest page (`guestPath`) instead of tickets.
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
      registration: { select: { id: true, status: true } },
    },
  });
  if (!order || order.userId !== user.id) return jsonError("Order not found", 404);
  const { userId: _userId, registration, ...rest } = order;
  return NextResponse.json({ order: { ...rest, guestPath: registration?.status === "CONFIRMED" ? guestPagePath(registration.id) : null } });
}
