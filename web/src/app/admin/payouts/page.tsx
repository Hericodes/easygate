import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { balances } from "@/lib/payouts";
import { SERVICE_FEE_PERCENT } from "@/lib/pricing";
import { money } from "@/lib/format";
import EmptyState from "@/components/EmptyState";
import RecordPayoutForm from "@/components/RecordPayoutForm";
import StatTile from "@/components/StatTile";
import { BanknoteIcon, CalendarIcon, LandmarkIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Processing", cls: "bg-amber-50 text-amber-700" },
  SUCCESS: { label: "Paid", cls: "bg-emerald-50 text-emerald-700" },
  FAILED: { label: "Failed", cls: "bg-red-50 text-red-700" },
  REVERSED: { label: "Reversed", cls: "bg-red-50 text-red-700" },
};

const lagos = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/** Money held for organizers, their withdrawals, and a place to record payouts made outside the app. */
export default async function AdminPayouts() {
  await requireAdmin("/admin/payouts");
  const all = (await balances()).sort((a, b) => b.balanceKobo - a.balanceKobo);
  const [people, eventFees, recent] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: all.map((b) => b.organizerId) } },
      select: { id: true, name: true, email: true, payoutAccount: true },
    }),
    prisma.eventActivation.aggregate({ where: { status: "PAID" }, _sum: { amountKobo: true }, _count: true }),
    prisma.payout.findMany({
      where: { kind: "WITHDRAWAL" },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { organizer: { select: { name: true } } },
    }),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const sum = (f: (b: (typeof all)[number]) => number) => all.reduce((n, b) => n + f(b), 0);
  const held = sum((b) => Math.max(0, b.balanceKobo));
  const available = sum((b) => b.availableKobo);
  const pending = sum((b) => b.pendingKobo);
  const fees = sum((b) => b.feeKobo);
  const failed = recent.filter((p) => p.status === "FAILED" || p.status === "REVERSED").length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Held for organizers" value={money(held)} hint="Keep this much in the Paystack balance" icon={<LandmarkIcon className="h-5 w-5" />} />
        <StatTile label="Withdrawable now" value={money(available)} hint="From events that have ended" icon={<CalendarIcon className="h-5 w-5" />} delay={60} />
        <StatTile label="Withdrawals processing" value={money(pending)} hint="Waiting for Paystack to confirm" icon={<BanknoteIcon className="h-5 w-5" />} delay={120} />
        <StatTile
          label="Look4Event fees"
          value={money(fees + (eventFees._sum.amountKobo ?? 0))}
          hint={`${SERVICE_FEE_PERCENT}% service fees ${money(fees)} + ${eventFees._count} free-event fee${eventFees._count === 1 ? "" : "s"}, before Paystack's charges`}
          icon={<TrendingUpIcon className="h-5 w-5" />}
          delay={180}
        />
      </div>

      <section className="card overflow-hidden">
        <h2 className="flex items-center justify-between border-b border-line p-4 font-bold">
          Recent withdrawals
          {failed > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">{failed} failed</span>}
        </h2>
        {recent.length === 0 ? (
          <p className="p-5 text-sm text-muted">No withdrawals yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((p) => {
              const s = STATUS[p.status];
              const bad = p.status === "FAILED" || p.status === "REVERSED";
              return (
                <li key={p.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${bad ? "bg-red-50/40" : ""}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{p.organizer.name}</p>
                    <p className="truncate text-xs text-muted">
                      {[lagos(p.createdAt), p.transferCode ?? p.transferReference, bad && p.failureReason].filter(Boolean).join(" · ")}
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
                        {!acct.recipientCode && <span className="text-hot"> · must re-save to withdraw</span>}
                      </>
                    ) : (
                      <span className="text-hot">No bank account yet</span>
                    )}
                  </p>
                </div>
                <dl className="grid grid-cols-4 gap-4 text-right text-xs">
                  <div>
                    <dt className="text-muted">Earned</dt>
                    <dd className="font-semibold tabular-nums">{money(b.earnedKobo)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Paid out</dt>
                    <dd className="font-semibold tabular-nums">{money(b.paidOutKobo)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{b.balanceKobo < 0 ? "Owes us" : "Held"}</dt>
                    <dd className={`font-bold tabular-nums ${b.balanceKobo > 0 ? "text-ink" : "text-muted"}`}>{money(Math.abs(b.balanceKobo))}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Withdrawable</dt>
                    <dd className="font-semibold tabular-nums">{money(b.availableKobo)}</dd>
                  </div>
                </dl>
                <RecordPayoutForm organizerId={b.organizerId} suggestedNaira={b.availableKobo / 100} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted">
        Organizers withdraw for themselves once an event has ended; Paystack sends the money from the Look4Event balance. Use
        &quot;Record payout&quot; only for money you sent outside the app. Held = paid sales minus fees and refunds, minus everything
        paid out.
      </p>
    </div>
  );
}
