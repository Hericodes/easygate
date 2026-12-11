import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { later } from "./later";
import { money } from "./format";
import { refundOrder } from "./tickets";
import { sendRefundAskDeclined, sendRefundAskReceived, sendRefundNotice } from "./notify";

/**
 * Buyers asking for a refund. Policy (see /refunds): a paid ticket can be refunded on request when the
 * organizer changed the start time or venue after it was bought, until the event starts, as long as none
 * of the order's tickets were used or sent to someone else. An admin approves or declines each request.
 * Approved refunds return everything the buyer paid, service fee included.
 */

type AskableOrder = {
  status: string;
  amountKobo: number;
  paidAt: Date | null;
  userId: string;
  refundAskStatus: string | null;
  event: { startsAt: Date; cancelledAt: Date | null; majorChangeAt: Date | null };
  tickets: { checkedInAt: Date | null; userId: string }[];
};

export type AskCheck = { ok: true } | { ok: false; why: string };

/** Whether the buyer can ask for a refund on this order right now, and if not, why. */
export function canAskForRefund(o: AskableOrder, now = Date.now()): AskCheck {
  if (o.status !== "PAID" || o.amountKobo <= 0) return { ok: false, why: "Only paid tickets can be refunded." };
  if (o.refundAskStatus === "PENDING") return { ok: false, why: "You've already asked. We'll email you our answer." };
  if (o.refundAskStatus === "DECLINED") return { ok: false, why: "Your refund request was declined." };
  if (o.event.cancelledAt) return { ok: false, why: "This event was cancelled, so you're refunded automatically." };
  if (o.event.startsAt.getTime() <= now) return { ok: false, why: "The event has already started." };
  if (!o.event.majorChangeAt || !o.paidAt || o.paidAt >= o.event.majorChangeAt) {
    return { ok: false, why: "Refunds are only available if the date, time or venue changes after you buy." };
  }
  if (o.tickets.some((t) => t.checkedInAt)) return { ok: false, why: "A ticket from this order has already been used." };
  if (o.tickets.some((t) => t.userId !== o.userId)) return { ok: false, why: "You sent a ticket from this order to someone else." };
  return { ok: true };
}

/** What canAskForRefund needs, for Prisma includes. */
export const ASK_INCLUDE = {
  event: { select: { startsAt: true, cancelledAt: true, majorChangeAt: true, title: true } },
  tickets: { select: { checkedInAt: true, userId: true } },
} as const;

export { REASONS } from "./refund-reasons";

/** The buyer asks for a refund on one of their orders. */
export async function askForRefund(user: { id: string; name: string }, reference: string, reason: string) {
  const order = await prisma.order.findUnique({ where: { reference }, include: ASK_INCLUDE });
  if (!order || order.userId !== user.id) throw new UserError("Order not found", 404);
  const check = canAskForRefund(order);
  if (!check.ok) throw new UserError(check.why);

  // Conditional, so two taps can't both create a request.
  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: "PAID", refundAskStatus: null },
    data: { refundAskStatus: "PENDING", refundAskReason: reason, refundAskedAt: new Date() },
  });
  if (claimed.count === 0) throw new UserError("You've already asked. We'll email you our answer.");

  await audit({
    actorId: user.id,
    action: "REFUND_ASKED",
    targetType: "ORDER",
    targetId: order.id,
    summary: `${user.name} asked for a refund of ${money(order.amountKobo)} for ${order.event.title}: ${reason}`,
  });
  later(() => sendRefundAskReceived(order.id));
}

/** An admin approves (refunds everything the buyer paid) or declines (with a reason the buyer sees) a request. */
export async function decideRefundAsk(admin: { id: string }, orderId: string, approve: boolean, note?: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { event: { select: { title: true } } } });
  if (!order || order.refundAskStatus !== "PENDING") throw new UserError("This refund request was already answered");

  if (!approve) {
    if (!note || note.trim().length < 3) throw new UserError("Tell the buyer why (they see this)");
    const done = await prisma.order.updateMany({
      where: { id: orderId, refundAskStatus: "PENDING" },
      data: { refundAskStatus: "DECLINED", refundAskNote: note.trim(), refundAskAnsweredAt: new Date() },
    });
    if (done.count === 0) throw new UserError("This refund request was already answered");
    await audit({
      actorId: admin.id,
      action: "REFUND_ASK_DECLINED",
      targetType: "ORDER",
      targetId: orderId,
      summary: `Declined a refund request for ${order.event.title} (${order.reference}): ${note.trim()}`,
    });
    later(() => sendRefundAskDeclined(orderId));
    return "DECLINED" as const;
  }

  // Claim it first so two admins can't both refund it.
  const claimed = await prisma.order.updateMany({ where: { id: orderId, refundAskStatus: "PENDING" }, data: { refundAskStatus: "APPROVED", refundAskAnsweredAt: new Date() } });
  if (claimed.count === 0) throw new UserError("This refund request was already answered");
  try {
    const outcome = await refundOrder(orderId, "Refunded at your request after the event changed");
    await audit({
      actorId: admin.id,
      action: "ORDER_REFUNDED",
      targetType: "ORDER",
      targetId: orderId,
      summary: `Approved a refund request: ${money(order.amountKobo)} for ${order.event.title} (${order.reference})`,
      detail: { outcome, askReason: order.refundAskReason },
    });
    later(() => sendRefundNotice(orderId));
    return outcome;
  } catch (err) {
    await prisma.order.update({ where: { id: orderId }, data: { refundAskStatus: "PENDING", refundAskAnsweredAt: null } });
    throw err;
  }
}
