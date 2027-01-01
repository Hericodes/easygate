import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { balanceFor, earningsByEvent } from "@/lib/payouts";
import EarningsView from "@/components/EarningsView";
import UnverifiedOrganizerNotice from "@/components/UnverifiedOrganizerNotice";
import { isVerifiedOrganizer } from "@/lib/auth";
import { pinStatus } from "@/lib/withdrawal-pin";

export const dynamic = "force-dynamic";

/** What you've earned, what you can request now, and where every payout is. */
export default async function PayoutsPage() {
  const user = await requireOrganizer();
  const [account, balance, payouts, byEvent, pin] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    earningsByEvent(user.id),
    pinStatus(user.id),
  ]);
  const blocked = !pin.set
    ? { reason: "Create a 4-digit withdrawal PIN first (below). It keeps your money safe if someone gets into your account.", href: "#withdrawal-pin", label: "Create PIN" }
    : !account
      ? { reason: "Add the bank account to pay into (below) to request payouts.", href: "#bank-account", label: "Add bank account" }
      : null;

  const view = <EarningsView balance={balance} payouts={payouts} byEvent={byEvent} account={account} pin={pin} blocked={blocked} />;
  if (isVerifiedOrganizer(user)) return view;
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { verificationRequestedAt: true } });
  return (
    <div className="space-y-5">
      <UnverifiedOrganizerNotice payouts requested={Boolean(me?.verificationRequestedAt)} hasBankAccount={Boolean(account)} />
      {view}
    </div>
  );
}
