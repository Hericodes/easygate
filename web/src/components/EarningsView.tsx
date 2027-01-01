import Link from "next/link";
import type { Payout, PayoutAccount } from "@prisma/client";
import type { Balance } from "@/lib/payouts";
import { money } from "@/lib/format";
import { EARLY_RELEASE_PERCENT, MIN_WITHDRAWAL_KOBO, PAYOUT_PROMISE_HOURS, SERVICE_FEE_PERCENT } from "@/lib/pricing";
import PayoutAccountForm from "./PayoutAccountForm";
import PinForm from "./PinForm";
import WithdrawForm from "./WithdrawForm";
import { AlertIcon, CheckIcon, ChevronLeftIcon, ClockIcon } from "./icons";

export type EventEarning = { id: string; title: string; startsAt: Date; endsAt: Date | null; tickets: number; earnedKobo: number; ended: boolean };

const lagos = (d: Date) =>
  d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const lagosDay = (d: Date) => d.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });
const expectedBy = (d: Date) => new Date(d.getTime() + PAYOUT_PROMISE_HOURS * 3600e3);

const CHIP: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Requested", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  SUCCESS: { label: "Paid", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  FAILED: { label: "Declined", cls: "bg-red-50 text-red-800 ring-red-200" },
  REVERSED: { label: "Returned by bank", cls: "bg-red-50 text-red-800 ring-red-200" },
};

/** The organizer's earnings page: balance, withdraw, withdrawals with their progress, earnings by event, PIN, bank account. */
export default function EarningsView({
  balance,
  payouts,
  byEvent,
  account,
  pin,
  blocked,
}: {
  balance: Balance;
  payouts: Payout[];
  byEvent: EventEarning[];
  account: PayoutAccount | null;
  pin: { set: boolean; needsPassword: boolean };
  /** What to set up before withdrawing, if anything, and where on this page. */
  blocked: { reason: string; href: string; label: string } | null;
}) {
  const paidKobo = balance.paidOutKobo - balance.pendingKobo + balance.splitKobo;
  const early = EARLY_RELEASE_PERCENT;
  /** When an upcoming event's money can be withdrawn, in words. */
  const releaseRule = balance.verified
    ? `${early}% of each ticket sale is yours to withdraw as soon as it's paid; the other ${100 - early}% unlocks when the event ends.`
    : `Each event's money becomes yours to withdraw once the event ends. Once you're verified, ${early}% of each sale can be withdrawn straight away.`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href="/organizer" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> Dashboard
        </Link>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Earnings & withdrawals</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          You keep the full price of every ticket (buyers pay the {SERVICE_FEE_PERCENT}% service fee on top). {releaseRule}
        </p>
      </div>

      {/* Balance + withdraw */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <section className="animate-fade-up flex flex-col justify-between rounded-3xl bg-ink p-6 text-paper sm:p-7">
          <div>
            <p className="text-sm text-paper/70">Available to withdraw</p>
            <p className="mt-1 font-display text-5xl font-semibold tracking-tight sm:text-6xl">{money(balance.availableKobo)}</p>
          </div>
          <dl className="mt-8 space-y-3 border-t border-paper/15 pt-5 text-sm">
            <Row label="Unlocks when your events end" value={money(balance.lockedKobo)} />
            <Row label="Requested, on its way" value={money(balance.pendingKobo)} />
            <Row label="Paid to your bank" value={money(paidKobo)} />
            <div className="border-t border-paper/15 pt-3">
              <Row label="Total earned" value={money(balance.earnedKobo + balance.splitKobo)} />
            </div>
          </dl>
        </section>

        <section className="card animate-fade-up p-5 sm:p-6" style={{ animationDelay: "60ms" }}>
          <h2 className="mb-4 text-xl font-bold">Withdraw</h2>
          <WithdrawForm
            availableKobo={balance.availableKobo}
            minimumKobo={MIN_WITHDRAWAL_KOBO}
            releaseRule={releaseRule}
            blocked={blocked}
            account={account ? { bankName: account.bankName, last4: account.accountNumber.slice(-4), accountName: account.accountName } : null}
          />
        </section>
      </div>

      {balance.balanceKobo < 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          Refunds after your last withdrawal mean you owe Look4Event {money(-balance.balanceKobo)}. It&apos;s taken from your next
          earnings.
        </p>
      )}

      {/* How it works */}
      <ol className="grid divide-y divide-line rounded-2xl border border-line bg-paper/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {[
          balance.verified
            ? ["Tickets sell", `${early}% of each sale moves into Available to withdraw at once; the rest when the event ends.`]
            : ["Your event ends", "Its ticket money moves into Available to withdraw."],
          ["You request a payout", "Choose an amount. It shows as Requested while Look4Event sends it to your bank."],
          ["You get paid", `We send it within ${PAYOUT_PROMISE_HOURS} hours and it changes to Paid. We email you and tell you in your notifications.`],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-3 px-4 py-3 sm:py-4">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</span>
            <div>
              <p className="text-sm font-semibold text-ink">{title}</p>
              <p className="text-xs text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Withdrawals */}
      <section className="card overflow-hidden">
        <h2 className="border-b border-line px-5 py-4 text-lg font-bold">Your withdrawals</h2>
        {payouts.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">Your withdrawals will show here, with where each one is.</p>
        ) : (
          <ul className="divide-y divide-line">
            {payouts.map((p) => {
              const manual = p.kind !== "WITHDRAWAL";
              const chip = manual ? CHIP.SUCCESS : CHIP[p.status];
              const failed = p.status === "FAILED" || p.status === "REVERSED";
              return (
                <li key={p.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-xl font-semibold tabular-nums text-ink">{money(p.amountKobo)}</p>
                      <p className="text-xs text-muted">
                        {manual ? `Paid by Look4Event · ${lagosDay(p.createdAt)}` : `Requested ${lagos(p.createdAt)}`}
                        {p.note ? ` · ${p.note}` : ""}
                      </p>
                    </div>
                    {chip && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${chip.cls}`}>{chip.label}</span>}
                  </div>

                  {!manual && p.status === "PENDING" && <Tracker expected={expectedBy(p.createdAt)} />}
                  {!manual && p.status === "SUCCESS" && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                      <CheckIcon className="h-3.5 w-3.5" /> Paid {lagos(p.completedAt ?? p.createdAt)}
                    </p>
                  )}
                  {failed && (
                    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                      The money is back in your balance, so you can request it again.
                      {p.failureReason ? ` Reason: ${p.failureReason}.` : ""}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Earnings by event */}
        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-4 text-lg font-bold">Earnings by event</h2>
          {byEvent.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">Earnings from paid tickets show here.</p>
          ) : (
            <ul className="divide-y divide-line">
              {byEvent.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/organizer/events/${e.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand-600">
                      {e.title}
                    </Link>
                    <p className="flex flex-wrap items-center gap-1 text-xs text-muted">
                      {e.ended ? (
                        <>
                          <CheckIcon className="h-3 w-3 text-accent" /> Ended · available
                        </>
                      ) : (
                        <>
                          <ClockIcon className="h-3 w-3" />{" "}
                          {balance.verified ? `${early}% available now · rest after ` : "Unlocks after "}
                          {lagosDay(e.endsAt ?? e.startsAt)}
                        </>
                      )}
                      <span>
                        · {e.tickets} ticket{e.tickets === 1 ? "" : "s"}
                      </span>
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums">{money(e.earnedKobo)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* PIN and bank account */}
        <div className="space-y-4">
          <section id="withdrawal-pin" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="text-lg font-bold">Withdrawal PIN</h2>
            <p className="mb-4 mt-0.5 text-sm text-muted">4 digits we ask for on every withdrawal and every bank account change.</p>
            <PinForm isSet={pin.set} needsPassword={pin.needsPassword} />
          </section>
          <section id="bank-account" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="text-lg font-bold">Bank account</h2>
            <p className="mb-4 mt-0.5 text-sm text-muted">Where your withdrawals are paid.</p>
            <PayoutAccountForm
              pinSet={pin.set}
              initial={
                account
                  ? { bankCode: account.bankCode, bankName: account.bankName, accountNumber: account.accountNumber, accountName: account.accountName }
                  : null
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-paper/70">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** Requested → Sending → Paid, for a payout Look4Event hasn't sent yet. */
function Tracker({ expected }: { expected: Date }) {
  const steps = [
    { label: "Requested", state: "done" },
    { label: "Sending", state: "now" },
    { label: "Paid", state: "next" },
  ] as const;
  return (
    <div className="mt-3">
      <ol className="flex items-center gap-2" aria-label="Withdrawal progress">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-1 items-center gap-2 last:flex-none" aria-current={s.state === "now" ? "step" : undefined}>
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <span
                className={`grid h-4 w-4 place-items-center rounded-full ${
                  s.state === "done" ? "bg-accent text-paper" : s.state === "now" ? "bg-amber-400 ring-4 ring-amber-100" : "border border-line bg-paper"
                }`}
              >
                {s.state === "done" && <CheckIcon className="h-2.5 w-2.5" strokeWidth={3} />}
              </span>
              <span className={s.state === "next" ? "text-muted" : "text-ink"}>{s.label}</span>
            </span>
            {i < steps.length - 1 && <span className={`h-px flex-1 ${s.state === "done" ? "bg-accent" : "bg-line"}`} />}
          </li>
        ))}
      </ol>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
        <ClockIcon className="h-3.5 w-3.5" /> Expected by {lagos(expected)}. You&apos;ll see Paid here, and get an email, as soon as it&apos;s sent.
      </p>
    </div>
  );
}
