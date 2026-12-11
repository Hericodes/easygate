import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { balanceFor } from "@/lib/payouts";
import { eventDate, money } from "@/lib/format";
import { paystackEnabled } from "@/lib/paystack";
import { SERVICE_FEE_PERCENT } from "@/lib/pricing";
import { accountHoldUntil, MIN_WITHDRAWAL_KOBO } from "@/lib/withdrawals";
import PayoutAccountForm from "@/components/PayoutAccountForm";
import StatTile from "@/components/StatTile";
import WithdrawForm from "@/components/WithdrawForm";
import { BanknoteIcon, CalendarIcon, ChevronLeftIcon, LandmarkIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "On its way", cls: "bg-amber-50 text-amber-700" },
  SUCCESS: { label: "Sent", cls: "bg-emerald-50 text-emerald-700" },
  FAILED: { label: "Failed, money returned", cls: "bg-red-50 text-red-700" },
  REVERSED: { label: "Reversed, money returned", cls: "bg-red-50 text-red-700" },
};

const lagos = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/** What you've earned, what you can withdraw now, and every withdrawal. */
export default async function PayoutsPage() {
  const user = await requireOrganizer();
  const [account, balance, payouts] = await Promise.all([
    prisma.payoutAccount.findUnique({ where: { userId: user.id } }),
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const hold = account ? accountHoldUntil(account) : null;
  const blockedReason = !account
    ? "Add the bank account to pay into (below) to start withdrawing."
    : paystackEnabled() && !account.recipientCode
      ? "Save your bank account again (below) to set up withdrawals."
      : hold
      ? `For your security, your new bank account can receive withdrawals from ${lagos(hold)}.`
      : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/organizer" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> Dashboard
        </Link>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Earnings & withdrawals</h1>
        <p className="mt-1 text-sm text-muted">
          You keep the full price of every ticket: buyers pay a {SERVICE_FEE_PERCENT}% service fee on top. Money for an event can be
          withdrawn once the event has ended, in case it&apos;s cancelled and buyers need refunds.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Available to withdraw" value={money(balance.availableKobo)} icon={<BanknoteIcon className="h-5 w-5" />} />
        <StatTile
          label="From upcoming events"
          value={money(balance.upcomingKobo)}
          hint="available after each event ends"
          icon={<CalendarIcon className="h-5 w-5" />}
          delay={60}
        />
        <StatTile
          label="Withdrawn"
          value={money(balance.paidOutKobo + balance.splitKobo)}
          hint={balance.pendingKobo ? `${money(balance.pendingKobo)} on its way` : undefined}
          icon={<LandmarkIcon className="h-5 w-5" />}
          delay={120}
        />
        <StatTile label="Total earnings" value={money(balance.earnedKobo + balance.splitKobo)} hint="all paid tickets" icon={<TrendingUpIcon className="h-5 w-5" />} delay={180} />
      </div>

      {balance.balanceKobo < 0 && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Refunds after your last withdrawal mean you owe Look4Event {money(-balance.balanceKobo)}. It&apos;s taken from your next
          earnings.
        </p>
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">Withdraw</h2>
        <p className="mb-4 mt-0.5 text-sm text-muted">
          Sent to {account ? `${account.bankName} ••••${account.accountNumber.slice(-4)}` : "your bank account"} by Paystack. Minimum{" "}
          {money(MIN_WITHDRAWAL_KOBO)}.
        </p>
        <WithdrawForm availableKobo={balance.availableKobo} minimumKobo={MIN_WITHDRAWAL_KOBO} blockedReason={blockedReason} />
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">Bank account</h2>
        <p className="mb-4 mt-0.5 text-sm text-muted">Where your withdrawals go.</p>
        <PayoutAccountForm
          holdUntil={hold ? lagos(hold) : null}
          initial={
            account
              ? { bankCode: account.bankCode, bankName: account.bankName, accountNumber: account.accountNumber, accountName: account.accountName }
              : null
          }
        />
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-line p-4 font-bold">Withdrawals and payouts</h2>
        {payouts.length === 0 ? (
          <p className="p-5 text-sm text-muted">None yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {payouts.map((p) => {
              const s = p.kind === "WITHDRAWAL" ? STATUS[p.status] : { label: "Paid by Look4Event", cls: "bg-sand text-muted" };
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{eventDate(p.createdAt)}</p>
                    <p className="truncate text-xs text-muted">
                      {[p.note, p.reference && `Ref ${p.reference}`, p.status !== "SUCCESS" && p.failureReason].filter(Boolean).join(" · ") ||
                        "Bank transfer"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold tabular-nums">{money(p.amountKobo)}</p>
                    {s && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
