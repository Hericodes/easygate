import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { needsEmailVerification, type SessionUser } from "./auth";
import { feeFor } from "./site";
import { paystackEnabled, refundTransaction } from "./paystack";

/**
 * Selling tickets.
 *
 * Seats are held when checkout starts (TicketType.held), for HOLD_MINUTES, so two people can never
 * pay for the same last seat. A hold ends one of three ways:
 *  - payment confirmed: held → sold, tickets issued (fulfillOrder)
 *  - payment failed or the buyer gave up: held released (releaseOrder)
 *  - time ran out: held released, order EXPIRED (expireStaleHolds, run before every new hold)
 * A payment that still arrives after its hold expired gets seats if any are left, otherwise it's refunded.
 */

export const HOLD_MINUTES = 15;

type Tx = Prisma.TransactionClient;

// No 0/O/1/I so codes are easy to read out at the door.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newTicketCode() {
  const bytes = crypto.randomBytes(10);
  let out = "L4E-"; // older tickets start with "EG-" or "JV-" and still work
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export function newReference() {
  return "L4E_" + Date.now().toString(36) + "_" + crypto.randomBytes(5).toString("hex");
}

/** Seats still available on a ticket type. */
export const seatsLeft = (t: { quantity: number; sold: number; held: number }) => Math.max(0, t.quantity - t.sold - t.held);

/**
 * Ends every seat hold whose time is up (optionally only for one ticket type), in one statement,
 * so it can't double-release a hold that a payment is confirming at the same moment.
 */
export async function expireStaleHolds(ticketTypeId?: string, db: Tx | typeof prisma = prisma) {
  const onlyType = ticketTypeId ? Prisma.sql`AND "ticketTypeId" = ${ticketTypeId}` : Prisma.empty;
  return db.$executeRaw`
    WITH expired AS (
      UPDATE "Order" SET "status" = 'EXPIRED'
      WHERE "status" = 'PENDING' AND "expiresAt" IS NOT NULL AND "expiresAt" < now() ${onlyType}
      RETURNING "ticketTypeId", "quantity"
    ), totals AS (
      SELECT "ticketTypeId", SUM("quantity")::int AS q FROM expired GROUP BY "ticketTypeId"
    )
    UPDATE "TicketType" t SET "held" = GREATEST(0, t."held" - totals.q)
    FROM totals WHERE t."id" = totals."ticketTypeId"`;
}

/** Takes `quantity` seats into `column` only if that many are left. Atomic: true if it worked. */
async function takeSeats(tx: Tx, ticketTypeId: string, quantity: number, column: "held" | "sold") {
  const col = Prisma.raw(`"${column}"`);
  const n = await tx.$executeRaw`
    UPDATE "TicketType" SET ${col} = ${col} + ${quantity}
    WHERE "id" = ${ticketTypeId} AND "sold" + "held" + ${quantity} <= "quantity"`;
  return n === 1;
}

async function issueTickets(tx: Tx, order: { id: string; userId: string; eventId: string; ticketTypeId: string; quantity: number }) {
  await tx.ticket.createMany({
    data: Array.from({ length: order.quantity }, () => ({
      code: newTicketCode(),
      orderId: order.id,
      userId: order.userId,
      eventId: order.eventId,
      ticketTypeId: order.ticketTypeId,
    })),
  });
}

/** True once an event is over for selling purposes (6 hours after it starts if it has no end time). */
const salesClosed = (e: { startsAt: Date; endsAt: Date | null }) =>
  Date.now() > (e.endsAt?.getTime() ?? e.startsAt.getTime() + 6 * 3600e3);

/**
 * Starts a purchase: checks the event, the buyer's limit and availability, then holds the seats.
 * Free orders are completed straight away (status PAID, tickets issued).
 */
export async function createOrder(input: {
  user: SessionUser;
  ticketTypeId: string;
  quantity: number;
  /** Tracking link code sent with the order (mobile app). */
  ref?: string | null;
  /** Tracking link codes remembered per event from links the buyer opened (website cookie). */
  refsByEvent?: Record<string, string>;
}) {
  const { user, ticketTypeId, quantity } = input;
  const tt = await prisma.ticketType.findUnique({
    where: { id: ticketTypeId },
    include: { event: { include: { organizer: { select: { payoutAccount: { select: { subaccountCode: true } } } } } } },
  });
  if (!tt || !tt.event.published || tt.event.status !== "APPROVED") throw new UserError("Ticket not found", 404);
  const event = tt.event;
  if (event.cancelledAt) throw new UserError("This event has been cancelled");
  if (salesClosed(event)) throw new UserError("This event has ended");

  const free = tt.priceKobo === 0;
  if (free && needsEmailVerification(user)) {
    throw new UserError("Confirm your email address first. We sent you a link; you can resend it from your profile.", 403);
  }

  await expireStaleHolds(tt.id);

  const amountKobo = tt.priceKobo * quantity;
  const feeKobo = feeFor(amountKobo);
  const subaccountCode = !free && paystackEnabled() ? (event.organizer.payoutAccount?.subaccountCode ?? null) : null;

  // Credit the tracking link the buyer came through, if it belongs to this event.
  const refCode = input.ref || input.refsByEvent?.[event.id];
  const source = refCode
    ? ((await prisma.trackingLink.findFirst({ where: { code: refCode, eventId: event.id }, select: { code: true } }))?.code ?? null)
    : null;

  return prisma.$transaction(async (tx) => {
    // One purchase at a time per buyer and event, so the per-account limit can't be beaten by
    // sending several orders at once.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`order:${user.id}:${event.id}`}))`;

    const [held, owned] = await Promise.all([
      tx.order.aggregate({ where: { userId: user.id, eventId: event.id, status: "PENDING" }, _sum: { quantity: true } }),
      tx.ticket.count({ where: { userId: user.id, eventId: event.id, voidedAt: null } }),
    ]);
    const already = owned + (held._sum.quantity ?? 0);
    if (already + quantity > event.maxPerUser) {
      const left = Math.max(0, event.maxPerUser - already);
      throw new UserError(
        left === 0
          ? `You already have the most tickets one person can get for this event (${event.maxPerUser}).`
          : `You can get ${left} more ticket${left === 1 ? "" : "s"} for this event (limit ${event.maxPerUser} per person).`,
      );
    }

    if (!(await takeSeats(tx, tt.id, quantity, free ? "sold" : "held"))) {
      throw new UserError(seatsLeft(tt) <= 0 ? "Sold out" : "Not enough tickets left");
    }

    const order = await tx.order.create({
      data: {
        reference: newReference(),
        quantity,
        amountKobo,
        feeKobo,
        subaccountCode,
        source,
        userId: user.id,
        eventId: event.id,
        ticketTypeId: tt.id,
        ...(free
          ? { status: "PAID", paidAt: new Date() }
          : { status: "PENDING", expiresAt: new Date(Date.now() + HOLD_MINUTES * 60e3) }),
      },
    });
    if (free) await issueTickets(tx, order);
    return { order, ticketType: tt, event };
  });
}

export type FulfilResult =
  | { ok: true; newlyPaid: boolean; orderId: string }
  | { ok: false; reason: "not-found" | "underpaid" | "refunded" | "sold-out" | "cancelled"; orderId?: string; needsRefund: boolean };

/**
 * Marks an order paid and issues its tickets. Idempotent: safe to call from both the Paystack
 * redirect and the webhook for the same order. `paidAmountKobo` is what Paystack says was paid.
 */
export async function fulfillOrder(reference: string, paidAmountKobo?: number): Promise<FulfilResult> {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { reference },
      include: { event: { select: { cancelledAt: true } } },
    });
    if (!order) return { ok: false, reason: "not-found", needsRefund: false };
    if (order.status === "PAID") return { ok: true, newlyPaid: false, orderId: order.id };
    if (order.status === "REFUNDED" || order.status === "REFUND_PENDING") {
      return { ok: false, reason: "refunded", orderId: order.id, needsRefund: false };
    }

    const releaseIfHeld = async (status: string, extra: Prisma.OrderUpdateManyMutationInput = {}) => {
      const changed = await tx.order.updateMany({ where: { id: order.id, status: "PENDING" }, data: { status, ...extra } });
      if (changed.count === 1) {
        await tx.ticketType.update({ where: { id: order.ticketTypeId }, data: { held: { decrement: order.quantity } } });
      } else {
        await tx.order.update({ where: { id: order.id }, data: { status, ...extra } });
      }
    };

    if (paidAmountKobo !== undefined && paidAmountKobo < order.amountKobo) {
      // Paid less than the price (shouldn't happen with Paystack): no tickets, refund what was paid.
      await releaseIfHeld("REFUND_PENDING", { paidAt: new Date(), refundReason: "Paid less than the ticket price" });
      return { ok: false, reason: "underpaid", orderId: order.id, needsRefund: true };
    }
    if (order.event.cancelledAt) {
      await releaseIfHeld("REFUND_PENDING", { paidAt: new Date(), refundReason: "The event was cancelled" });
      return { ok: false, reason: "cancelled", orderId: order.id, needsRefund: true };
    }

    // Normal case: the seats were held for this order. Move them from held to sold.
    const claimed = await tx.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: { status: "PAID", paidAt: new Date() },
    });
    if (claimed.count === 1) {
      await tx.ticketType.update({
        where: { id: order.ticketTypeId },
        data: { held: { decrement: order.quantity }, sold: { increment: order.quantity } },
      });
      await issueTickets(tx, order);
      return { ok: true, newlyPaid: true, orderId: order.id };
    }

    // The hold had already ended (expired or marked failed). Take fresh seats if there are any.
    if (await takeSeats(tx, order.ticketTypeId, order.quantity, "sold")) {
      await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: new Date() } });
      await issueTickets(tx, order);
      return { ok: true, newlyPaid: true, orderId: order.id };
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: "REFUND_PENDING", paidAt: new Date(), refundReason: "Sold out before the payment finished" },
    });
    return { ok: false, reason: "sold-out", orderId: order.id, needsRefund: true };
  });
}

/** Ends a hold early because the payment failed or was abandoned. */
export async function releaseOrder(reference: string, status: "FAILED" | "EXPIRED" = "FAILED") {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { reference } });
    if (!order) return false;
    const changed = await tx.order.updateMany({ where: { id: order.id, status: "PENDING" }, data: { status } });
    if (changed.count === 1) {
      await tx.ticketType.update({ where: { id: order.ticketTypeId }, data: { held: { decrement: order.quantity } } });
    }
    return changed.count === 1;
  });
}

export type RefundOutcome = "REFUNDED" | "REFUND_PENDING";

/**
 * Refunds an order: voids its tickets (so they can't be used), puts the seats back on sale
 * (unless the event is cancelled), and asks Paystack to return the money.
 * Paid orders stay REFUND_PENDING until Paystack confirms (refund.processed webhook).
 * If Paystack refuses or can't be reached, refundRequestedAt stays empty and it can be retried.
 */
export async function refundOrder(orderId: string, reason: string): Promise<RefundOutcome> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { event: { select: { cancelledAt: true } } } });
  if (!order) throw new UserError("Order not found", 404);
  if (order.status === "REFUNDED") return "REFUNDED";
  if (order.status === "REFUND_PENDING" && order.refundRequestedAt) return "REFUND_PENDING";
  if (order.status !== "PAID" && order.status !== "REFUND_PENDING") {
    throw new UserError("Only paid orders can be refunded");
  }

  // 1) Stop the tickets working and release the seats.
  await prisma.$transaction(async (tx) => {
    const voided = await tx.ticket.updateMany({ where: { orderId, voidedAt: null }, data: { voidedAt: new Date() } });
    if (voided.count > 0) {
      // The seats go back on sale (a cancelled event sells nothing, so there it only keeps the counts right).
      await tx.ticketType.update({ where: { id: order.ticketTypeId }, data: { sold: { decrement: voided.count } } });
    }
    await tx.order.update({
      where: { id: orderId },
      data: { status: order.amountKobo === 0 ? "REFUNDED" : "REFUND_PENDING", refundReason: order.refundReason ?? reason },
    });
  });

  // 2) Free tickets: nothing to pay back.
  if (order.amountKobo === 0) {
    await prisma.order.update({ where: { id: orderId }, data: { refundedAt: new Date() } });
    return "REFUNDED";
  }

  // 3) Claim the refund request, so two clicks (or a click and the daily retry) can't ask Paystack twice.
  const claim = await prisma.order.updateMany({
    where: { id: orderId, status: "REFUND_PENDING", refundRequestedAt: null },
    data: { refundRequestedAt: new Date() },
  });
  if (claim.count === 0) return "REFUND_PENDING";

  // Without Paystack (development), the mock payment is "refunded" at once.
  if (!paystackEnabled()) {
    await prisma.order.update({ where: { id: orderId }, data: { status: "REFUNDED", refundedAt: new Date() } });
    return "REFUNDED";
  }
  try {
    await refundTransaction(order.reference, reason);
  } catch (err) {
    // Back to "not requested": shows up as "Retry refund" for admins, and the daily job tries again.
    console.error("Paystack refund failed", order.reference, err);
    await prisma.order.update({ where: { id: orderId }, data: { refundRequestedAt: null } });
  }
  return "REFUND_PENDING";
}

/** Paystack has paid the money back (refund.processed webhook). */
export async function markRefunded(reference: string) {
  await prisma.order.updateMany({
    where: { reference, status: { in: ["REFUND_PENDING", "PAID"] } },
    data: { status: "REFUNDED", refundedAt: new Date() },
  });
}

/** Paystack couldn't pay the money back (refund.failed webhook): admins see it as needing a retry. */
export async function markRefundFailed(reference: string) {
  await prisma.order.updateMany({ where: { reference, status: "REFUND_PENDING" }, data: { refundRequestedAt: null } });
}
