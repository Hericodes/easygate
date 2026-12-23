import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { balanceFor, earningsByEvent } from "@/lib/payouts";
import { accountHoldUntil } from "@/lib/withdrawals";
import EarningsView from "@/components/EarningsView";
import UnverifiedOrganizerNotice from "@/components/UnverifiedOrganizerNotice";
import { isVerifiedOrganizer } from "@/lib/auth";

export const dynamic = "force-dynamic";

const lagos = (d: Date) =>
  d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** What you've earned, what you can request now, and where every payout is. */
export default async function PayoutsPage() {
  const user = await requireOrganizer();
  const [account, balance, payouts, byEvent] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    earningsByEvent(user.id),
  ]);
  const hold = account ? accountHoldUntil(account) : null;
  const blockedReason = !account
    ? "Add the bank account to pay into (below) to request payouts."
    : hold
      ? `For your security, your new bank account can receive payouts from ${lagos(hold)}.`
      : null;

  const view = <EarningsView balance={balance} payouts={payouts} byEvent={byEvent} account={account} holdUntil={hold} blockedReason={blockedReason} />;
  if (isVerifiedOrganizer(user)) return view;
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { verificationRequestedAt: true } });
  return (
    <div className="space-y-5">
      <UnverifiedOrganizerNotice payouts requested={Boolean(me?.verificationRequestedAt)} hasBankAccount={Boolean(account)} />
      {view}
    </div>
  );
}
