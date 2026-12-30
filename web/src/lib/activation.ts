import crypto from "crypto";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { FREE_EVENT_FEE_KOBO, guestLimit, hostingFeeKobo, onlineFeeTier, ONLINE_EVENT_FEE_TIERS } from "./pricing";
import { publishesWithoutReview } from "./auth";
import { later } from "./later";
import { sendEventReviewed } from "./notify";

/**
 * The hosting fee for a free event: N500 for a public one, by guest limit for a private or code-only one
 * (pricing.ts). An event where every ticket is free starts as UNPAID and stays hidden (not even in the admin
 * review queue) until the organizer pays, verified or not; then it becomes PENDING like any other event, or goes
 * live at once for a verified organizer. The payment belongs to the event: a rejected event can be fixed and
 * resubmitted without paying again, and an edit that needs a bigger fee only pays the difference.
 * Admins' own events don't pay.
 */

/** Activation references start with this, so payment callbacks know it isn't a ticket order. */
export const ACTIVATION_PREFIX = "L4E_ACT_";

export const isActivationReference = (reference: string) => reference.startsWith(ACTIVATION_PREFIX);

/** What the organizer has paid in hosting fees for this event so far. */
export async function feePaidKobo(eventId: string) {
  const r = await prisma.eventActivation.aggregate({ where: { eventId, status: "PAID" }, _sum: { amountKobo: true } });
  return r._sum.amountKobo ?? 0;
}

/** The most guests a free online event's fee covers (Infinity for the top tier). */
export function guestsCovered(paidKobo: number) {
  const covered = ONLINE_EVENT_FEE_TIERS.filter((t) => t.feeKobo <= paidKobo);
  return covered.length ? covered[covered.length - 1].upTo : 0;
}

/** What an edit would make the event: its access and guest limit, for a bigger fee paid before saving. */
export type FeeTarget = { access: string; guests: number };

/** The edit needs more fee than was paid (e.g. raising a N100 event above 50 guests). The organizer pays the difference first. */
export class FeeTopUpError extends UserError {
  constructor(public target: FeeTarget, public amountKobo: number, message: string) {
    super(message, 402);
  }
}

const requiredFor = (target: FeeTarget) => (target.access === "PUBLIC" ? FREE_EVENT_FEE_KOBO : onlineFeeTier(target.guests).feeKobo);

/**
 * Starts a hosting-fee payment. Without `topUp`: the fee for an UNPAID event (N500 for a free public event, the
 * guest-limit tier for a free online one). With `topUp`: the difference an edit needs before it can be saved.
 * Returns the activation; its reference goes to the payment hub.
 */
export async function startActivation(
  event: { id: string; status: string; cancelledAt: Date | null },
  userId: string,
  topUp?: FeeTarget,
) {
  if (event.cancelledAt) throw new UserError("This event is cancelled");
  let required: number;
  if (topUp) {
    required = requiredFor(topUp);
  } else {
    if (event.status !== "UNPAID") throw new UserError("This event doesn't need the submission fee");
    const current = await prisma.event.findUniqueOrThrow({
      where: { id: event.id },
      select: { access: true, ticketTypes: { select: { priceKobo: true, quantity: true } } },
    });
    required = hostingFeeKobo(current.access, current.ticketTypes);
  }
  const due = required - (await feePaidKobo(event.id));
  if (due <= 0) throw new UserError(topUp ? "Your fee already covers this. Save your changes again." : "This event's fee is already paid");
  return prisma.eventActivation.create({
    data: {
      reference: ACTIVATION_PREFIX + Date.now().toString(36) + "_" + crypto.randomBytes(5).toString("hex"),
      amountKobo: due,
      eventId: event.id,
      userId,
    },
  });
}

/** What the payment is called at checkout. */
export function feeDescription(event: { access: string; ticketTypes: { quantity: number }[] }, topUp?: FeeTarget) {
  const access = topUp?.access ?? event.access;
  if (access === "PUBLIC") return "Free-event fee";
  const guests = topUp?.guests ?? guestLimit(event.ticketTypes);
  const upTo = onlineFeeTier(guests).upTo;
  return upTo === Infinity ? "Online event fee (over 300 guests)" : `Online event fee (up to ${upTo} guests)`;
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
  let wasUnpaid = false;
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
    wasUnpaid = moved.count > 0;
    return true;
  });

  if (claimed) {
    await audit({
      actorId: activation.userId,
      action: "EVENT_FEE_PAID",
      targetType: "EVENT",
      targetId: activation.eventId,
      summary: `Paid ${activation.amountKobo / 100} naira in hosting fees for ${activation.event.title}; ${published ? "published (verified organizer)" : wasUnpaid ? "sent for review" : "to cover more guests"}`,
    });
    if (published) later(() => sendEventReviewed(activation.eventId));
  }
  return { ok: true, eventId: activation.eventId, newlyPaid: claimed };
}

/** The payment hub says the fee payment didn't go through. */
export async function failActivation(reference: string) {
  await prisma.eventActivation.updateMany({ where: { reference, status: "PENDING" }, data: { status: "FAILED" } });
}
