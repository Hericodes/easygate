import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { balanceFor } from "@/lib/payouts";
import { paystackEnabled } from "@/lib/paystack";
import { platformFeePercent } from "@/lib/site";
import { eventDate, money } from "@/lib/format";
import PayoutAccountForm from "@/components/PayoutAccountForm";
import StatTile from "@/components/StatTile";
import { BanknoteIcon, ChevronLeftIcon, LandmarkIcon, ReceiptIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/** What you've earned, what's been paid, and where it's paid to. */
export default async function PayoutsPage() {
  const user = await requireOrganizer();
  const [account, balance, payouts] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const fee = platformFeePercent();
  const net = balance.grossKobo - balance.feeKobo;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/organizer" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> Dashboard
        </Link>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Earnings & payouts</h1>
        <p className="mt-1 text-sm text-muted">
          {fee > 0 ? `Look4Event keeps ${fee}% of each paid ticket; the rest is yours.` : "You keep the full price of every ticket."} Refunds
          come out of your earnings.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Ticket sales" value={money(balance.grossKobo)} icon={<ReceiptIcon className="h-5 w-5" />} />
        <StatTile label="Your earnings" value={money(net)} hint={fee > 0 ? `after ${money(balance.feeKobo)} fee` : undefined} icon={<TrendingUpIcon className="h-5 w-5" />} delay={60} />
        <StatTile
          label="Paid to you"
          value={money(balance.paidOutKobo + balance.splitKobo)}
          hint={balance.splitKobo ? `${money(balance.splitKobo)} by Paystack directly` : undefined}
          icon={<BanknoteIcon className="h-5 w-5" />}
          delay={120}
        />
        <StatTile
          label={balance.balanceKobo < 0 ? "You owe" : "Still to be paid"}
          value={money(Math.abs(balance.balanceKobo))}
          hint={balance.clawbackKobo ? `includes ${money(balance.clawbackKobo)} of refunds` : undefined}
          icon={<LandmarkIcon className="h-5 w-5" />}
          delay={180}
        />
      </div>

      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">Payout account</h2>
        <p className="mb-4 mt-0.5 text-sm text-muted">Where your money goes.</p>
        <PayoutAccountForm
          paystack={paystackEnabled()}
          initial={
            account
              ? {
                  bankCode: account.bankCode,
                  bankName: account.bankName,
                  accountNumber: account.accountNumber,
                  accountName: account.accountName,
                  subaccountCode: account.subaccountCode,
                }
              : null
          }
        />
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-line p-4 font-bold">Payouts from Look4Event</h2>
        {payouts.length === 0 ? (
          <p className="p-5 text-sm text-muted">
            None yet.{" "}
            {account?.subaccountCode
              ? "Sales made with your Paystack payout account are paid by Paystack, so they don't appear here."
              : "Add your payout account above; payouts are recorded here when we send them."}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{eventDate(p.createdAt)}</p>
                  <p className="truncate text-xs text-muted">{[p.reference && `Ref ${p.reference}`, p.note].filter(Boolean).join(" · ") || "Bank transfer"}</p>
                </div>
                <p className="font-bold tabular-nums">{money(p.amountKobo)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
