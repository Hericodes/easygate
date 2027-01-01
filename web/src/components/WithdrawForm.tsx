"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { money } from "@/lib/format";
import { PAYOUT_PROMISE_HOURS } from "@/lib/pricing";
import { ArrowRightIcon, ChevronLeftIcon, CircleCheckIcon, ClockIcon, LandmarkIcon, LockIcon } from "./icons";
import { PinField } from "./PinForm";

type Account = { bankName: string; last4: string; accountName: string };

const lagos = (d: Date) =>
  d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Withdraw available earnings: type an amount, review it, confirm with the PIN. The withdrawal then shows as
 * "Requested" until Look4Event sends it and marks it Paid.
 */
export default function WithdrawForm({
  availableKobo,
  minimumKobo,
  account,
  blocked,
  releaseRule,
}: {
  availableKobo: number;
  minimumKobo: number;
  /** When ticket money becomes withdrawable, in words (it differs for verified organizers). */
  releaseRule?: string;
  account: Account | null;
  /** What to set up before withdrawing (PIN, bank account), if anything, and where. */
  blocked?: { reason: string; href: string; label: string } | null;
}) {
  const router = useRouter();
  const maxNaira = Math.floor(availableKobo / 100);
  const minNaira = minimumKobo / 100;
  const [digits, setDigits] = useState("");
  const [step, setStep] = useState<"enter" | "review" | "done">("enter");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<{ amountKobo: number; by: Date } | null>(null);

  const naira = Number(digits || 0);
  const problem =
    !digits ? null : naira < minNaira ? `The smallest withdrawal is ${money(minimumKobo)}.` : naira > maxNaira ? `You can withdraw up to ${money(maxNaira * 100)}.` : null;
  const valid = digits !== "" && !problem;

  async function confirmWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/organizer/withdrawals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountNaira: naira, pin }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    setPin("");
    if (!res.ok) {
      return setError(body.error ?? "Couldn't request the payout. Try again.");
    }
    setSent({ amountKobo: naira * 100, by: new Date(Date.now() + PAYOUT_PROMISE_HOURS * 3600e3) });
    setStep("done");
    setDigits("");
    router.refresh();
  }

  if (step === "done" && sent) {
    return (
      <div role="status" className="animate-pop text-center">
        <CircleCheckIcon className="mx-auto h-12 w-12 text-accent" />
        <p className="mt-3 font-display text-2xl font-semibold text-ink">Payout requested</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          <span className="font-semibold text-ink">{money(sent.amountKobo)}</span> is on its way. We&apos;ll send it to your bank
          within {PAYOUT_PROMISE_HOURS} hours, by <span className="font-semibold text-ink">{lagos(sent.by)}</span> at the latest.
        </p>
        <p className="mx-auto mt-2 max-w-sm text-xs text-muted">
          It shows as <span className="font-semibold">Requested</span> below and changes to <span className="font-semibold">Paid</span>{" "}
          as soon as we&apos;ve sent it. We&apos;ll email you too.
        </p>
        <button type="button" onClick={() => setStep("enter")} className="btn-ghost mt-4">
          Done
        </button>
      </div>
    );
  }

  if (blocked || !account) {
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-xl bg-sand/60 p-4 text-sm text-ink">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          <p>{blocked?.reason ?? "Add the bank account to pay into (below) to start withdrawing."}</p>
        </div>
        {blocked && (
          <a href={blocked.href} className="btn-primary w-full py-3">
            {blocked.label}
          </a>
        )}
      </div>
    );
  }

  if (availableKobo < minimumKobo) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-sand/60 p-4 text-sm text-ink">
        <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
        <p>
          Nothing to withdraw yet. {releaseRule ?? "Ticket money becomes available as soon as each event ends."} You can withdraw once
          there&apos;s at least {money(minimumKobo)}.
        </p>
      </div>
    );
  }

  const to = (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-paper px-3 py-2.5">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
        <LandmarkIcon className="h-4 w-4" />
      </span>
      <div className="min-w-0 text-sm">
        <p className="truncate font-semibold text-ink">{account.accountName}</p>
        <p className="text-muted">
          {account.bankName} · ••••{account.last4}
        </p>
      </div>
    </div>
  );

  if (step === "review") {
    return (
      <form onSubmit={confirmWithdrawal} className="space-y-4">
        <div className="text-center">
          <p className="text-sm text-muted">You&apos;re withdrawing</p>
          <p className="font-display text-4xl font-semibold tracking-tight text-ink">{money(naira * 100)}</p>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">To</p>
          {to}
        </div>
        <ul className="space-y-1.5 text-sm text-muted">
          <li className="flex justify-between">
            <span>Transfer fee</span> <span className="font-semibold text-accent">Free</span>
          </li>
          <li className="flex justify-between">
            <span>Arrives</span> <span className="font-semibold text-ink">Within {PAYOUT_PROMISE_HOURS} hours</span>
          </li>
        </ul>
        <div>
          <PinField id="wd-pin" label="Your withdrawal PIN" value={pin} onChange={setPin} autoFocus />
          <a href="#withdrawal-pin" className="mt-1.5 inline-block py-1 text-xs font-semibold text-brand-600 hover:underline">
            Forgot PIN?
          </a>
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={() => { setStep("enter"); setError(""); setPin(""); }} disabled={loading} className="btn-ghost">
            <ChevronLeftIcon className="h-4 w-4" /> Back
          </button>
          <button disabled={loading || pin.length !== 4} className="btn-primary flex-1">
            {loading ? "Requesting…" : `Request payout`}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) setStep("review");
      }}
      className="space-y-4"
    >
      <div>
        <div className="flex items-baseline justify-between">
          <label className="label" htmlFor="wd-amount">
            How much do you want to withdraw?
          </label>
        </div>
        <div className={`flex items-center rounded-2xl border bg-paper px-4 transition-colors focus-within:border-brand-600 ${problem ? "border-red-400" : "border-line"}`}>
          <span className="font-display text-2xl text-muted">₦</span>
          <input
            id="wd-amount"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={digits ? Number(digits).toLocaleString("en-NG") : ""}
            onChange={(e) => {
              setError("");
              setDigits(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10));
            }}
            className="w-full bg-transparent px-2 py-3 font-display text-3xl font-semibold tracking-tight text-ink outline-none placeholder:text-line"
            aria-describedby="wd-help"
          />
          <button
            type="button"
            onClick={() => setDigits(String(maxNaira))}
            className="shrink-0 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100"
          >
            Withdraw all
          </button>
        </div>
        <p id="wd-help" className={`mt-1.5 text-xs ${problem ? "text-red-700" : "text-muted"}`}>
          {problem ?? `Between ${money(minimumKobo)} and ${money(maxNaira * 100)}.`}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted">To</p>
        {to}
      </div>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={!valid} className="btn-primary w-full py-3">
        Continue <ArrowRightIcon className="h-4 w-4" />
      </button>
      <p className="text-center text-xs text-muted">No transfer fee · arrives within {PAYOUT_PROMISE_HOURS} hours</p>
    </form>
  );
}
