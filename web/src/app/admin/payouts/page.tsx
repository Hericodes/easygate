import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { balances } from "@/lib/payouts";
import { accountIsNew } from "@/lib/withdrawals";
import { EARLY_RELEASE_PERCENT, PAYOUT_PROMISE_HOURS, SERVICE_FEE_PERCENT } from "@/lib/pricing";
import { money } from "@/lib/format";
import EmptyState from "@/components/EmptyState";
import RecordPayoutForm from "@/components/RecordPayoutForm";
import PayoutRequestActions from "@/components/PayoutRequestActions";
import StatTile from "@/components/StatTile";
import VerifyOrganizerButton from "@/components/VerifyOrganizerButton";
import { isVerifiedOrganizer } from "@/lib/auth";
import { VERIFY_CHECKLIST } from "@/lib/organizer-verification";
import { BanknoteIcon, CalendarIcon, LandmarkIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Requested", cls: "bg-amber-50 text-amber-700" },
  SUCCESS: { label: "Paid", cls: "bg-emerald-50 text-emerald-700" },
  FAILED: { label: "Declined", cls: "bg-red-50 text-red-700" },
  REVERSED: { label: "Returned by bank", cls: "bg-red-50 text-red-700" },
};

const lagos = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/**
 * Money held for organizers and their payout requests. Ticket money sits in Avenz Lab's balance (it collects for
 * Look4Event through its payment hub); admins send each requested payout by bank transfer, then mark it Paid here.
 */
export default async function AdminPayouts() {
  await requireAdmin("/admin/payouts");
  const all = (await balances()).sort((a, b) => b.balanceKobo - a.balanceKobo);
  const [people, eventFees, recent] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: all.map((b) => b.organizerId) } },
      select: { id: true, name: true, email: true, role: true, organizerVerifiedAt: true, payoutAccount: true },
    }),
    prisma.eventActivation.aggregate({ where: { status: "PAID" }, _sum: { amountKobo: true }, _count: true }),
    prisma.payout.findMany({
      where: { kind: "WITHDRAWAL", status: { not: "PENDING" } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { organizer: { select: { name: true } } },
    }),
  ]);
  // Oldest first: the order they should be paid in.
  const requests = await prisma.payout.findMany({
    where: { kind: "WITHDRAWAL", status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { organizer: { select: { id: true, name: true, email: true, role: true, organizerVerifiedAt: true, payoutAccount: true } } },
  });
  const byId = new Map(people.map((p) => [p.id, p]));
  const balanceOf = new Map(all.map((b) => [b.organizerId, b]));
  const sum = (f: (b: (typeof all)[number]) => number) => all.reduce((n, b) => n + f(b), 0);
  const held = sum((b) => Math.max(0, b.balanceKobo));
  const available = sum((b) => b.availableKobo);
  const pending = sum((b) => b.pendingKobo);
  const fees = sum((b) => b.feeKobo);
  const failed = recent.filter((p) => p.status === "FAILED" || p.status === "REVERSED").length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Held for organizers" value={money(held)} hint="Keep this much in Avenz Lab's balance for them" icon={<LandmarkIcon className="h-5 w-5" />} />
        <StatTile label="Withdrawable now" value={money(available)} hint={`Ended events, plus ${EARLY_RELEASE_PERCENT}% of upcoming sales for verified organizers`} icon={<CalendarIcon className="h-5 w-5" />} delay={60} />
        <StatTile label="Payout requests" value={money(pending)} hint={`${requests.length} waiting for you to send`} icon={<BanknoteIcon className="h-5 w-5" />} delay={120} />
        <StatTile
          label="Look4Event fees"
          value={money(fees + (eventFees._sum.amountKobo ?? 0))}
          hint={`${SERVICE_FEE_PERCENT}% service fees ${money(fees)} + ${eventFees._count} free-event fee${eventFees._count === 1 ? "" : "s"}, before payment processing charges`}
          icon={<TrendingUpIcon className="h-5 w-5" />}
          delay={180}
        />
      </div>

      <section className="card overflow-hidden" id="requests">
        <h2 className="flex items-center justify-between border-b border-line p-4 font-bold">
          Payout requests
          {requests.length > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">{requests.length} to send</span>}
        </h2>
        {requests.length === 0 ? (
          <p className="p-5 text-sm text-muted">No payout requests waiting.</p>
        ) : (
          <ul className="divide-y divide-line">
            {requests.map((p) => {
              const acct = p.organizer.payoutAccount;
              const late = Date.now() - p.createdAt.getTime() > PAYOUT_PROMISE_HOURS * 3600e3;
              // The account saved now may differ from the one shown when the request was made (p.note).
              const changed = acct && p.note && !p.note.includes(`••••${acct.accountNumber.slice(-4)}`);
              return (
                <li key={p.id} className="space-y-3 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{p.organizer.name}</p>
                      <p className="truncate text-xs text-muted">{p.organizer.email}</p>
                      <p className="mt-1 text-xs text-muted">
                        Requested {lagos(p.createdAt)}
                        {late && <span className="font-semibold text-hot"> · over {PAYOUT_PROMISE_HOURS} hours ago</span>}
                      </p>
                    </div>
                    <p className="font-display text-2xl font-semibold tabular-nums text-ink">{money(p.amountKobo)}</p>
                  </div>
                  <div className="rounded-xl bg-paper px-3 py-2 text-sm">
                    {acct ? (
                      <>
                        Send to <span className="font-semibold">{acct.accountName}</span> · {acct.bankName} ·{" "}
                        <span className="font-mono font-semibold">{acct.accountNumber}</span>
                        {changed && <span className="block text-xs font-semibold text-hot">The bank account changed after this request: check with the organizer before paying.</span>}
                      </>
                    ) : (
                      <span className="text-hot">No bank account saved: decline it and ask the organizer to add one.</span>
                    )}
                  </div>
                  {acct && accountIsNew(acct) && (
                    <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
                      <span className="font-semibold">New bank account, added or changed {lagos(acct.updatedAt)}. </span>
                      Call the organizer on the number you already have and confirm it before you send the money.
                    </p>
                  )}
                  {(() => {
                    // Their balance after this request is less than what's still to come from upcoming events,
                    // so part of it is early money (EARLY_RELEASE_PERCENT) for events that haven't happened yet.
                    const b = balanceOf.get(p.organizer.id);
                    return b && b.upcomingKobo > 0 && b.balanceKobo < b.upcomingKobo ? (
                      <p className="rounded-xl bg-sand/60 px-3 py-2 text-xs text-ink">
                        Part of this is early money ({EARLY_RELEASE_PERCENT}% of ticket sales) for events that haven&apos;t happened yet.
                        If one is cancelled, its refunds come out of this organizer&apos;s next earnings.
                      </p>
                    ) : null;
                  })()}
                  {!isVerifiedOrganizer(p.organizer) && (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                      <p className="min-w-0 flex-1">
                        <span className="font-semibold">Not verified yet: verify before paying. </span>
                        {VERIFY_CHECKLIST}
                      </p>
                      <VerifyOrganizerButton userId={p.organizer.id} name={p.organizer.name} verified={false} checklist={VERIFY_CHECKLIST} />
                    </div>
                  )}
                  <PayoutRequestActions payoutId={p.id} amountLabel={money(p.amountKobo)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="flex items-center justify-between border-b border-line p-4 font-bold">
          Recent payouts
          {failed > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">{failed} not paid</span>}
        </h2>
        {recent.length === 0 ? (
          <p className="p-5 text-sm text-muted">No payouts yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((p) => {
              const s = STATUS[p.status];
              const bad = p.status === "FAILED" || p.status === "REVERSED";
              return (
                <li key={p.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${bad ? "bg-red-50/40" : ""}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{p.organizer.name}</p>
                    <p className="truncate text-xs text-muted">
                      {[lagos(p.completedAt ?? p.createdAt), p.reference ?? p.transferCode, bad && p.failureReason].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {p.status === "SUCCESS" && <PayoutRequestActions payoutId={p.id} amountLabel={money(p.amountKobo)} paid />}
                    <div className="text-right">
                      <p className="font-bold tabular-nums">{money(p.amountKobo)}</p>
                      {s && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>}
                    </div>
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
                  <p className="font-bold text-ink">
                    {p?.name ?? "Deleted account"}
                    {p && !isVerifiedOrganizer(p) && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Not verified</span>}
                  </p>
                  <p className="truncate text-xs text-muted">{p?.email}</p>
                  <p className="mt-1 text-xs text-muted">
                    {acct ? (
                      <>
                        {acct.bankName} · <span className="font-mono">{acct.accountNumber}</span> · {acct.accountName}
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
        Organizers request a payout once an event has ended. Send it by bank transfer from Avenz Lab&apos;s account to the account
        shown, then &quot;Mark paid&quot; with the transfer reference. Use &quot;Record payout&quot; only for money you sent without a
        request. Held = paid sales minus fees and refunds, minus everything paid out or requested.
      </p>
    </div>
  );
}
