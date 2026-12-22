import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { refundOrder } from "@/lib/tickets";
import { audit } from "@/lib/audit";
import { later } from "@/lib/later";
import { sendRefundNotice } from "@/lib/notify";
import { money } from "@/lib/format";

const schema = z.object({ reason: z.string().trim().min(3, "Give a short reason (the buyer sees it)").max(200) });

/** Admin refunds a paid order (or retries one the payment hub didn't accept). Tickets stop working straight away. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const { reason } = schema.parse(await req.json());
    const order = await prisma.order.findUnique({ where: { id }, include: { event: { select: { title: true } } } });
    if (!order) return jsonError("Order not found", 404);
    const retry = order.status === "REFUND_PENDING";

    const outcome = await refundOrder(id, reason);
    await audit({
      actorId: admin!.id,
      action: retry ? "REFUND_RETRIED" : "ORDER_REFUNDED",
      targetType: "ORDER",
      targetId: id,
      summary: `${retry ? "Retried refund of" : "Refunded"} ${money(order.amountKobo)} for ${order.event.title} (${order.reference})`,
      detail: { reason, outcome },
    });
    if (!retry) later(() => sendRefundNotice(id));
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true, refundRequestedAt: true } });
    return NextResponse.json({ outcome, order: fresh });
  } catch (err) {
    return handleError(err);
  }
}
