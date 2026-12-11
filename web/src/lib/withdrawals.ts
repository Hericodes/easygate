import crypto from "crypto";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { balanceFor } from "./payouts";
import { initiateTransfer, paystackEnabled, verifyTransfer } from "./paystack";
import { later } from "./later";
import { sendWithdrawalUpdate } from "./notify";
import { money } from "./format";
import { MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS } from "./pricing";

export { MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS };

/**
 * Organizer withdrawals, sent automatically through Paystack Transfers from Look4Event's Paystack balance.
 * Only money from events that have ended can be withdrawn (see lib/payouts.ts). Look4Event pays the
 * transfer fee. Safety: a new or changed bank account can't receive a withdrawal for 24 hours, and the
 * organizer is emailed about every withdrawal.
 */

export const ACCOUNT_HOLD_HOURS = 24;

/** When a recently changed payout account may first receive a withdrawal, or null if it already can. */
export function accountHoldUntil(account: { updatedAt: Date }, now = Date.now()) {
  const until = account.updatedAt.getTime() + ACCOUNT_HOLD_HOURS * 3600e3;
  return until > now ? new Date(until) : null;
}

/** Paystack transfer statuses that mean "still on its way". */
const ON_THE_WAY = new Set(["pending", "received", "otp", "processing", "queued"]);

export async function requestWithdrawal(user: { id: string; name: string }, amountKobo: number) {
  if (!Number.isInteger(amountKobo) || amountKobo < MIN_WITHDRAWAL_KOBO) {
    throw new UserError(`The smallest withdrawal is ${money(MIN_WITHDRAWAL_KOBO)}`);
  }
  const account = await prisma.payoutAccount.findUnique({ where: { userId: user.id } });
  if (!account) throw new UserError("Add the bank account to pay into first");
  if (paystackEnabled() && !account.recipientCode) throw new UserError("Save your bank account again to set up withdrawals");
  const hold = accountHoldUntil(account);
  if (hold) {
    throw new UserError(
      `For your security, a new bank account can receive withdrawals ${ACCOUNT_HOLD_HOURS} hours after it's added. Try again after ${hold.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}.`,
    );
  }

  // One withdrawal at a time per organizer, so two taps can't both spend the same balance.
  const payout = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`withdraw:${user.id}`}))`;
    const balance = await balanceFor(user.id, tx);
    if (amountKobo > balance.availableKobo) {
      throw new UserError(
        balance.availableKobo < MIN_WITHDRAWAL_KOBO
          ? "Nothing to withdraw yet. Money for an event becomes available once the event has ended."
          : `You can withdraw up to ${money(balance.availableKobo)} right now.`,
      );
    }
    return tx.payout.create({
      data: {
        organizerId: user.id,
        amountKobo,
        kind: "WITHDRAWAL",
        status: "PENDING",
        transferReference: `l4e-wd-${crypto.randomUUID()}`,
        note: `To ${account.bankName} ••••${account.accountNumber.slice(-4)}`,
      },
    });
  });

  let status = "PENDING";
  let failureReason: string | null = null;
  let transferCode: string | null = null;
  if (paystackEnabled()) {
    try {
      const t = await initiateTransfer({
        amountKobo,
        recipientCode: account.recipientCode!,
        reference: payout.transferReference!,
        reason: `Look4Event earnings for ${user.name}`,
      });
      transferCode = t.transfer_code;
      // Stays PENDING ("Processing") even if Paystack answers "success" here: it only becomes "Paid" when
      // Paystack's transfer.success webhook (or the daily check) confirms the money reached the bank.
      if (t.status !== "success" && !ON_THE_WAY.has(t.status)) [status, failureReason] = ["FAILED", `Paystack said: ${t.status}`];
      if (t.status === "otp") {
        // The Paystack account still wants an OTP for transfers: it waits until someone enters it.
        Sentry.captureMessage(`Withdrawal ${payout.transferReference} is waiting for a Paystack OTP. Turn off OTP for transfers.`);
      }
    } catch (err) {
      status = "FAILED";
      failureReason = err instanceof Error ? err.message : "Paystack didn't accept the transfer";
      console.error("Withdrawal transfer failed", payout.transferReference, err);
      Sentry.captureException(err);
    }
  } else {
    // Development without Paystack: pretend it arrived, so the flow can be tried locally.
    status = "SUCCESS";
  }

  const saved = await prisma.payout.update({
    where: { id: payout.id },
    data: { status, failureReason, transferCode, completedAt: status === "SUCCESS" ? new Date() : null },
  });
  await audit({
    actorId: user.id,
    action: status === "FAILED" ? "WITHDRAWAL_FAILED" : "WITHDRAWAL_REQUESTED",
    targetType: "PAYOUT",
    targetId: payout.id,
    summary: `${user.name} withdrew ${money(amountKobo)}${status === "FAILED" ? ` (failed: ${failureReason})` : ""}`,
  });
  if (status === "FAILED") {
    throw new UserError("We couldn't send your withdrawal right now. Your money is safe; please try again later.", 502);
  }
  later(() => sendWithdrawalUpdate(saved.id));
  return saved;
}

/** Paystack's final word on a transfer (webhook or daily check). Idempotent. */
export async function settleWithdrawal(reference: string, outcome: "SUCCESS" | "FAILED" | "REVERSED", reason?: string) {
  const payout = await prisma.payout.findUnique({ where: { transferReference: reference } });
  if (!payout || payout.status === outcome) return false;
  // A success can later be reversed; a failure is final.
  if (payout.status === "FAILED" || payout.status === "REVERSED") return false;
  await prisma.payout.update({
    where: { id: payout.id },
    data: {
      status: outcome,
      completedAt: outcome === "SUCCESS" ? new Date() : payout.completedAt,
      failureReason: outcome === "SUCCESS" ? null : (reason ?? payout.failureReason ?? "Paystack couldn't complete the transfer"),
    },
  });
  await audit({
    actorId: null,
    action: `WITHDRAWAL_${outcome}`,
    targetType: "PAYOUT",
    targetId: payout.id,
    summary: `Withdrawal of ${money(payout.amountKobo)} ${outcome === "SUCCESS" ? "arrived" : outcome === "REVERSED" ? "was reversed" : "failed"}`,
  });
  later(() => sendWithdrawalUpdate(payout.id));
  return true;
}

/** Daily: ask Paystack about withdrawals still "on the way" after an hour (in case a webhook was missed). */
export async function reconcileWithdrawals(limit = 50) {
  if (!paystackEnabled()) return { checked: 0, settled: 0 };
  const stuck = await prisma.payout.findMany({
    where: { kind: "WITHDRAWAL", status: "PENDING", createdAt: { lt: new Date(Date.now() - 3600e3) } },
    take: limit,
    select: { transferReference: true, transferCode: true },
  });
  let settled = 0;
  for (const p of stuck) settled += Number(await checkWithdrawal(p, true));
  return { checked: stuck.length, settled };
}

/**
 * When an organizer opens their earnings page: ask Paystack about their withdrawals still "Processing" after a
 * few minutes, so the page shows "Paid" even if a webhook went missing. Never throws.
 */
export async function refreshWithdrawals(organizerId: string) {
  if (!paystackEnabled()) return;
  const pending = await prisma.payout.findMany({
    where: { organizerId, kind: "WITHDRAWAL", status: "PENDING", createdAt: { lt: new Date(Date.now() - 5 * 60e3) } },
    take: 3,
    select: { transferReference: true, transferCode: true },
  });
  await Promise.all(pending.map((p) => checkWithdrawal(p, false)));
}

/** Settles one withdrawal from Paystack's answer. `giveUp`: free the money if Paystack never received it. */
async function checkWithdrawal(p: { transferReference: string | null; transferCode: string | null }, giveUp: boolean) {
  const ref = p.transferReference!;
  try {
    const t = await verifyTransfer(ref);
    if (t.status === "success") return settleWithdrawal(ref, "SUCCESS");
    if (t.status === "failed") return settleWithdrawal(ref, "FAILED", t.reason);
    if (t.status === "reversed") return settleWithdrawal(ref, "REVERSED", t.reason);
  } catch (err) {
    // No transfer code means Paystack never got it (e.g. the server stopped mid-request): free the money.
    if (giveUp && !p.transferCode) return settleWithdrawal(ref, "FAILED", "The transfer never reached Paystack");
    console.error("Couldn't check withdrawal", ref, err);
  }
  return false;
}
