"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { money } from "@/lib/format";
import { BanknoteIcon } from "./icons";

/** Withdraw available earnings to the saved bank account. */
export default function WithdrawForm({
  availableKobo,
  minimumKobo,
  blockedReason,
}: {
  availableKobo: number;
  minimumKobo: number;
  /** Why withdrawing isn't possible right now (no account, security wait), if so. */
  blockedReason?: string | null;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(Math.floor(availableKobo / 100)));
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [loading, setLoading] = useState(false);
  const enough = availableKobo >= minimumKobo;

  async function withdraw(e: React.FormEvent) {
    e.preventDefault();
    const naira = Number(amount);
    if (!confirm(`Withdraw ${money(naira * 100)} to your bank account?`)) return;
    setLoading(true);
    setError("");
    const res = await fetch("/api/organizer/withdrawals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountNaira: naira }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return setError(body.error ?? "Couldn't withdraw. Try again.");
    setDone(`${money(naira * 100)} is on its way. You'll receive your payment within 24–48 hours.`);
    router.refresh();
  }

  if (done) {
    return <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{done}</p>;
  }
  if (blockedReason) return <p className="text-sm text-muted">{blockedReason}</p>;
  if (!enough) {
    return (
      <p className="text-sm text-muted">
        You can withdraw once at least {money(minimumKobo)} is available. Money for an event becomes available when the event ends.
      </p>
    );
  }
  return (
    <form onSubmit={withdraw} className="flex flex-wrap items-end gap-3">
      <div className="w-44">
        <label className="label" htmlFor="wd-amount">Amount (₦)</label>
        <input
          id="wd-amount"
          type="number"
          inputMode="numeric"
          min={minimumKobo / 100}
          max={Math.floor(availableKobo / 100)}
          step="1"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="input"
        />
      </div>
      <button disabled={loading} className="btn-primary h-[46px] px-5">
        <BanknoteIcon className="h-4 w-4" /> {loading ? "Sending…" : "Withdraw"}
      </button>
      <p className="w-full text-xs text-muted">You&apos;ll receive your payment within 24–48 hours. No transfer fee.</p>
      {error && <p className="w-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
