import crypto from "crypto";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { FREE_EVENT_FEE_KOBO } from "./pricing";
import { publishesWithoutReview } from "./auth";
import { later } from "./later";
import { sendEventReviewed } from "./notify";

/**
 * The N500 fee to submit a free event. An event where every ticket is free starts as UNPAID and
 * stays hidden (not even in the admin review queue) until the organizer pays, verified or not; then it
 * becomes PENDING like any other event, or goes live at once for a verified organizer. The payment belongs to the event: a rejected event can be fixed and
 * resubmitted without paying again. Admins' own events don't pay.
 */

/** Activation references start with this, so payment callbacks know it isn't a ticket order. */
export const ACTIVATION_PREFIX = "L4E_ACT_";

export const isActivationReference = (reference: string) => reference.startsWith(ACTIVATION_PREFIX);

/** Starts a N500 payment for an UNPAID event. Returns the reference to send to the payment hub. */
export async function startActivation(event: { id: string; status: string; cancelledAt: Date | null }, userId: string) {
  if (event.cancelledAt) throw new UserError("This event is cancelled");
  if (event.status !== "UNPAID") throw new UserError("This event doesn't need the submission fee");
  const activation = await prisma.eventActivation.create({
    data: {
      reference: ACTIVATION_PREFIX + Date.now().toString(36) + "_" + crypto.randomBytes(5).toString("hex"),
      amountKobo: FREE_EVENT_FEE_KOBO,
      eventId: event.id,
      userId,
    },
  });
  return activation;
}

export type ActivationResult =
  | { ok: true; eventId: string; newlyPaid: boolean }
  | { ok: false; reason: "not-found" | "underpaid"; eventId?: string };

/**
 * The payment hub confirmed a fee payment (redirect, webhook or the dev mock). Idempotent: the redirect and
 * the webhook can both arrive. Sends the event to review.
 */
export async function confirmActivation(reference: string, paidAmountKobo?: number): Promise<ActivationResult> {
  const activation = await prisma.eventActivation.findUnique({
    where: { reference },
    include: { event: { select: { title: true, organizer: { select: { role: true, organizerVerifiedAt: true } } } } },
  });
  if (!activation) return { ok: false, reason: "not-found" };
  if (paidAmountKobo !== undefined && paidAmountKobo < activation.amountKobo) {
    await prisma.eventActivation.updateMany({ where: { id: activation.id, status: "PENDING" }, data: { status: "FAILED" } });
    return { ok: false, reason: "underpaid", eventId: activation.eventId };
  }

  const goesLive = publishesWithoutReview(activation.event.organizer);
  let published = false;
  const claimed = await prisma.$transaction(async (tx) => {
    const n = await tx.eventActivation.updateMany({
      where: { id: activation.id, status: { not: "PAID" } },
      data: { status: "PAID", paidAt: new Date() },
    });
    if (n.count === 0) return false;
    await tx.event.update({ where: { id: activation.eventId }, data: { activationPaidAt: new Date() } });
    // Only an event still waiting for the fee moves on; one an admin already handled keeps its status.
    const moved = await tx.event.updateMany({
      where: { id: activation.eventId, status: "UNPAID" },
      data: goesLive ? { status: "APPROVED", reviewedAt: new Date() } : { status: "PENDING" },
    });
    published = goesLive && moved.count > 0;
    return true;
  });

  if (claimed) {
    await audit({
      actorId: activation.userId,
      action: "EVENT_FEE_PAID",
      targetType: "EVENT",
      targetId: activation.eventId,
      summary: `Paid the free-event fee for ${activation.event.title}; ${published ? "published (verified organizer)" : "sent for review"}`,
    });
    if (published) later(() => sendEventReviewed(activation.eventId));
  }
  return { ok: true, eventId: activation.eventId, newlyPaid: claimed };
}

/** The payment hub says the fee payment didn't go through. */
export async function failActivation(reference: string) {
  await prisma.eventActivation.updateMany({ where: { reference, status: "PENDING" }, data: { status: "FAILED" } });
}
