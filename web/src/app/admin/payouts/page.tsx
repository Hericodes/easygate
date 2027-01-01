import { requireAdmin } from "@/lib/admin";
import { adminPayouts } from "@/lib/admin-lists";
import { EARLY_RELEASE_PERCENT, PAYOUT_PROMISE_HOURS, SERVICE_FEE_PERCENT } from "@/lib/pricing";
import { money } from "@/lib/format";
import EmptyState from "@/components/EmptyState";
import RecordPayoutForm from "@/components/RecordPayoutForm";
import PayoutRequestActions from "@/components/PayoutRequestActions";
import StatTile from "@/components/StatTile";
import VerifyOrganizerButton from "@/components/VerifyOrganizerButton";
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
  const { stats, requests, recent, organizers } = await adminPayouts();
  const failed = recent.filter((p) => p.status === "FAILED" || p.status === "REVERSED").length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Held for organizers" value={money(stats.heldKobo)} hint="Keep this much in Avenz Lab's balance for them" icon={<LandmarkIcon className="h-5 w-5" />} />
        <StatTile label="Withdrawable now" value={money(stats.availableKobo)} hint={`Ended events, plus ${EARLY_RELEASE_PERCENT}% of upcoming sales for verified organizers`} icon={<CalendarIcon className="h-5 w-5" />} delay={60} />
        <StatTile label="Payout requests" value={money(stats.pendingKobo)} hint={`${requests.length} waiting for you to send`} icon={<BanknoteIcon className="h-5 w-5" />} delay={120} />
        <StatTile
          label="Look4Event fees"
          value={money(stats.serviceFeesKobo + stats.eventFeesKobo)}
          hint={`${SERVICE_FEE_PERCENT}% service fees ${money(stats.serviceFeesKobo)} + ${stats.eventFees} free-event fee${stats.eventFees === 1 ? "" : "s"}, before payment processing charges`}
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
              const acct = p.account;
              return (
                <li key={p.id} className="space-y-3 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{p.organizer.name}</p>
                      <p className="truncate text-xs text-muted">{p.organizer.email}</p>
                      <p className="mt-1 text-xs text-muted">
                        Requested {lagos(p.createdAt)}
                        {p.late && <span className="font-semibold text-hot"> · over {PAYOUT_PROMISE_HOURS} hours ago</span>}
                      </p>
                    </div>
                    <p className="font-display text-2xl font-semibold tabular-nums text-ink">{money(p.amountKobo)}</p>
                  </div>
                  <div className="rounded-xl bg-paper px-3 py-2 text-sm">
                    {acct ? (
                      <>
                        Send to <span className="font-semibold">{acct.accountName}</span> · {acct.bankName} ·{" "}
                        <span className="font-mono font-semibold">{acct.accountNumber}</span>
                        {p.accountChanged && <span className="block text-xs font-semibold text-hot">The bank account changed after this request: check with the organizer before paying.</span>}
                      </>
                    ) : (
                      <span className="text-hot">No bank account saved: decline it and ask the organizer to add one.</span>
                    )}
                  </div>
                  {acct && p.accountNew && (
                    <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
                      <span className="font-semibold">New bank account, added or changed {lagos(acct.updatedAt)}. </span>
                      Call the organizer on the number you already have and confirm it before you send the money.
                    </p>
                  )}
                  {p.early && (
                    <p className="rounded-xl bg-sand/60 px-3 py-2 text-xs text-ink">
                      Part of this is early money ({EARLY_RELEASE_PERCENT}% of ticket sales) for events that haven&apos;t happened yet.
                      If one is cancelled, its refunds come out of this organizer&apos;s next earnings.
                    </p>
                  )}
                  {!p.organizer.verified && (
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
                    <p className="text-sm font-semibold text-ink">{p.organizer}</p>
                    <p className="truncate text-xs text-muted">
                      {[lagos(p.at), p.reference, bad && p.failureReason].filter(Boolean).join(" · ")}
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

      {organizers.length === 0 ? (
        <EmptyState icon={<LandmarkIcon className="h-7 w-7" />} title="No earnings yet" text="Organizers appear here after their first paid ticket sale." />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {organizers.map((b) => {
            const acct = b.account;
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink">
                    {b.name}
                    {b.verified === false && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Not verified</span>}
                  </p>
                  <p className="truncate text-xs text-muted">{b.email}</p>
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
                <RecordPayoutForm organizerId={b.id} suggestedNaira={b.availableKobo / 100} />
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
