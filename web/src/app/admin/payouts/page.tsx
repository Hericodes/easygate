import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { balances } from "@/lib/payouts";
import { platformFeePercent } from "@/lib/site";
import { money } from "@/lib/format";
import EmptyState from "@/components/EmptyState";
import RecordPayoutForm from "@/components/RecordPayoutForm";
import StatTile from "@/components/StatTile";
import { BanknoteIcon, LandmarkIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/** What each organizer is owed, where to pay them, and a place to record payouts. */
export default async function AdminPayouts() {
  await requireAdmin("/admin/payouts");
  const all = (await balances()).sort((a, b) => b.balanceKobo - a.balanceKobo);
  const people = await prisma.user.findMany({
    where: { id: { in: all.map((b) => b.organizerId) } },
    select: { id: true, name: true, email: true, payoutAccount: true },
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  const owed = all.reduce((n, b) => n + Math.max(0, b.balanceKobo), 0);
  const fees = all.reduce((n, b) => n + b.feeKobo, 0);
  const split = all.reduce((n, b) => n + b.splitKobo, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile label="Owed to organizers" value={money(owed)} hint="Pay by bank transfer, then record it" icon={<LandmarkIcon className="h-5 w-5" />} />
        <StatTile label="Paid by Paystack split" value={money(split)} hint="Settled automatically" icon={<BanknoteIcon className="h-5 w-5" />} delay={60} />
        <StatTile
          label="Look4Event fees"
          value={money(fees)}
          hint={`${platformFeePercent()}% of paid tickets (PLATFORM_FEE_PERCENT)`}
          icon={<TrendingUpIcon className="h-5 w-5" />}
          delay={120}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {all.length === 0 ? (
        <EmptyState icon={<LandmarkIcon className="h-7 w-7" />} title="No earnings yet" text="Organizers appear here after their first paid ticket sale." />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {all.map((b) => {
            const p = byId.get(b.organizerId);
            const acct = p?.payoutAccount;
            return (
              <li key={b.organizerId} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink">{p?.name ?? "Deleted account"}</p>
                  <p className="truncate text-xs text-muted">{p?.email}</p>
                  <p className="mt-1 text-xs text-muted">
                    {acct ? (
                      <>
                        {acct.bankName} · <span className="font-mono">{acct.accountNumber}</span> · {acct.accountName}
                        {acct.subaccountCode ? " · Paystack split on" : ""}
                      </>
                    ) : (
                      <span className="text-hot">No payout account yet</span>
                    )}
                  </p>
                </div>
                <dl className="grid grid-cols-3 gap-4 text-right text-xs">
                  <div>
                    <dt className="text-muted">Earned</dt>
                    <dd className="font-semibold tabular-nums">{money(b.earnedKobo)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Paid out</dt>
                    <dd className="font-semibold tabular-nums">{money(b.paidOutKobo)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{b.balanceKobo < 0 ? "Owes us" : "Balance"}</dt>
                    <dd className={`font-bold tabular-nums ${b.balanceKobo > 0 ? "text-ink" : "text-muted"}`}>{money(Math.abs(b.balanceKobo))}</dd>
                  </div>
                </dl>
                <RecordPayoutForm organizerId={b.organizerId} suggestedNaira={Math.max(0, b.balanceKobo) / 100} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted">
        Balance = paid sales minus fees, minus refunds of sales Paystack already split to the organizer, minus payouts recorded here.
      </p>
    </div>
  );
}
