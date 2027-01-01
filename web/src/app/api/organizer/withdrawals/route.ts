import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";
import { balanceFor, earningsByEvent } from "@/lib/payouts";
import { EARLY_RELEASE_PERCENT } from "@/lib/pricing";
import { verificationState } from "@/lib/organizer-dashboard";
import { pinStatus, verifyPin } from "@/lib/withdrawal-pin";
import { MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS, requestWithdrawal } from "@/lib/withdrawals";

/** The organizer's balance, earnings by event, withdrawal history and payout account (last 4 digits only), and the rules the app shows. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
  const [balance, withdrawals, account, pin, byEvent, verification] = await Promise.all([
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    pinStatus(user.id),
    earningsByEvent(user.id),
    verificationState(user),
  ]);
  return NextResponse.json({
    balance,
    withdrawals,
    minimumKobo: MIN_WITHDRAWAL_KOBO,
    earlyPercent: EARLY_RELEASE_PERCENT,
    promiseHours: PAYOUT_PROMISE_HOURS,
    account: account ? { bankName: account.bankName, last4: account.accountNumber.slice(-4), accountName: account.accountName } : null,
    pin,
    byEvent,
    verification,
  });
}

const schema = z.object({
  amountNaira: z.coerce.number().positive("Enter an amount").max(100_000_000),
  pin: z.string().max(10).optional(),
});

/** Request a payout of available earnings (see lib/payouts.ts) to the saved bank account (an admin sends it by bank transfer). Needs the withdrawal PIN. */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
    const { amountNaira, pin } = schema.parse(await req.json());
    await verifyPin(user.id, pin);
    await enforce(`withdraw:${user.id}`, 5, 3600, "Too many withdrawals in an hour. Try again later.");
    const payout = await requestWithdrawal(user, Math.round(amountNaira * 100));
    return NextResponse.json({ payout });
  } catch (err) {
    return handleError(err);
  }
}
