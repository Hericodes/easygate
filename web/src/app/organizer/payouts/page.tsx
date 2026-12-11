import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { balanceFor, earningsByEvent } from "@/lib/payouts";
import { paystackEnabled } from "@/lib/paystack";
import { accountHoldUntil, refreshWithdrawals } from "@/lib/withdrawals";
import EarningsView from "@/components/EarningsView";

export const dynamic = "force-dynamic";

const lagos = (d: Date) =>
  d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** What you've earned, what you can withdraw now, and where every withdrawal is. */
export default async function PayoutsPage() {
  const user = await requireOrganizer();
  // Catch up on any withdrawal Paystack has finished but whose webhook we missed.
  await refreshWithdrawals(user.id);
  const [account, balance, payouts, byEvent] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    earningsByEvent(user.id),
  ]);
  const hold = account ? accountHoldUntil(account) : null;
  const blockedReason = !account
    ? "Add the bank account to pay into (below) to start withdrawing."
    : paystackEnabled() && !account.recipientCode
      ? "Save your bank account again (below) to set up withdrawals. It only takes a moment."
      : hold
        ? `For your security, your new bank account can receive withdrawals from ${lagos(hold)}.`
        : null;

  return <EarningsView balance={balance} payouts={payouts} byEvent={byEvent} account={account} holdUntil={hold} blockedReason={blockedReason} />;
}
