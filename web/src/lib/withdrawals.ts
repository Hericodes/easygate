import crypto from "crypto";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { balanceFor } from "./payouts";
import { later } from "./later";
import { sendWithdrawalRequestToAdmins, sendWithdrawalUpdate } from "./notify";
import { money } from "./format";
import { EARLY_RELEASE_PERCENT, MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS } from "./pricing";
import { assertVerifiedForPayout } from "./organizer-verification";

export { MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS };

/**
 * Organizer payouts. Ticket money is collected by Avenz Lab (Look4Event's payment partner) through its payment hub,
 * and Look4Event holds no payment-provider key, so nothing is sent automatically:
 *
 *   1. the organizer requests a payout (verified organizers: 70% of upcoming events' ticket money plus everything from
 *      ended events; others: only ended events; see lib/payouts.ts). It shows as "Requested", the amount is set aside
 *      at once so it can't be requested twice, and admins are alerted (email + the notifications bell);
 *   2. an admin sends the money to the organizer's saved bank account outside the app, then marks the request Paid
 *      with the bank transfer reference, or declines it with a reason (the money goes back to the balance);
 *   3. a paid payout the bank returned can be marked Reversed (the money goes back to the balance).
 *
 * Safety: admins are warned to check with the organizer when the bank account is new or changed, an organizer must be verified by an admin
 * before a request can be marked paid (see lib/organizer-verification.ts), and the organizer is emailed at each step
 * and sees it in their notifications.
 * Statuses (Payout.kind WITHDRAWAL): PENDING (requested) → SUCCESS (paid) → REVERSED, or PENDING → FAILED (declined).
 */

/** For this long after a bank account is added or changed, admins are told to check with the organizer before paying. */
export const NEW_ACCOUNT_HOURS = 24;

/** True if the payout account was added or changed recently (someone who broke into an account would change it). */
export const accountIsNew = (account: { updatedAt: Date }, now = Date.now()) => account.updatedAt.getTime() + NEW_ACCOUNT_HOURS * 3600e3 > now;

export async function requestWithdrawal(user: { id: string; name: string }, amountKobo: number) {
  if (!Number.isInteger(amountKobo) || amountKobo < MIN_WITHDRAWAL_KOBO) {
    throw new UserError(`The smallest payout is ${money(MIN_WITHDRAWAL_KOBO)}`);
  }
  const account = await prisma.payoutAccount.findUnique({ where: { userId: user.id } });
  if (!account) throw new UserError("Add the bank account to pay into first");

  // One request at a time per organizer, so two taps can't both spend the same balance.
  const payout = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`withdraw:${user.id}`}))`;
    const balance = await balanceFor(user.id, tx);
    if (amountKobo > balance.availableKobo) {
      throw new UserError(
        balance.availableKobo < MIN_WITHDRAWAL_KOBO
          ? balance.verified
            ? `Nothing to withdraw yet. ${EARLY_RELEASE_PERCENT}% of each ticket sale becomes available as tickets sell, and the rest when the event ends.`
            : "Nothing to withdraw yet. Money for an event becomes available once the event has ended."
          : `You can request up to ${money(balance.availableKobo)} right now.`,
      );
    }
    return tx.payout.create({
      data: {
        organizerId: user.id,
        amountKobo,
        kind: "WITHDRAWAL",
        status: "PENDING",
        transferReference: `l4e-wd-${crypto.randomUUID()}`,
        note: `To ${account.bankName} ••••${account.accountNumber.slice(-4)} (${account.accountName})`,
      },
    });
  });

  await audit({
    actorId: user.id,
    action: "WITHDRAWAL_REQUESTED",
    targetType: "PAYOUT",
    targetId: payout.id,
    summary: `${user.name} requested a payout of ${money(amountKobo)}`,
  });
  later(() => sendWithdrawalUpdate(payout.id));
  later(() => sendWithdrawalRequestToAdmins(payout.id));
  return payout;
}

export type WithdrawalOutcome = "SUCCESS" | "FAILED" | "REVERSED";

/**
 * An admin's decision on a payout request: SUCCESS (sent; `reference` is the bank transfer reference), FAILED
 * (declined; `reason` is shown to the organizer and the money returns to their balance) or REVERSED (a paid payout the
 * bank sent back). Returns false if the payout was already decided another way (e.g. two admins at once).
 */
export async function settleWithdrawal(
  payoutId: string,
  outcome: WithdrawalOutcome,
  by: { adminId: string; reference?: string | null; reason?: string | null },
) {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, include: { organizer: { select: { name: true } } } });
  if (!payout || payout.kind !== "WITHDRAWAL") throw new UserError("Payout request not found", 404);
  const from = outcome === "REVERSED" ? "SUCCESS" : "PENDING";
  if (outcome === "SUCCESS" && !by.reference?.trim()) throw new UserError("Enter the bank transfer reference");
  if (outcome !== "SUCCESS" && !by.reason?.trim()) throw new UserError("Say why, so the organizer knows");
  if (outcome === "SUCCESS") await assertVerifiedForPayout(payout.organizerId);

  const changed = await prisma.payout.updateMany({
    where: { id: payout.id, status: from },
    data:
      outcome === "SUCCESS"
        ? { status: "SUCCESS", reference: by.reference!.trim().slice(0, 100), recordedById: by.adminId, completedAt: new Date(), failureReason: null }
        : { status: outcome, failureReason: by.reason!.trim().slice(0, 300), recordedById: by.adminId, ...(outcome === "FAILED" ? { completedAt: new Date() } : {}) },
  });
  if (changed.count === 0) return false;

  const verb = outcome === "SUCCESS" ? "paid" : outcome === "FAILED" ? "declined" : "marked as returned by the bank";
  await audit({
    actorId: by.adminId,
    action: `WITHDRAWAL_${outcome}`,
    targetType: "PAYOUT",
    targetId: payout.id,
    summary: `Payout of ${money(payout.amountKobo)} to ${payout.organizer.name} ${verb}`,
    detail: { reference: by.reference ?? null, reason: by.reason ?? null },
  });
  later(() => sendWithdrawalUpdate(payout.id));
  return true;
}
