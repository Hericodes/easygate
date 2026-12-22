"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Admin: settle an organizer's payout request after sending the money outside the app. "Mark paid" needs the bank
 * transfer reference; "Decline" needs a reason (the money goes back to the organizer's balance). `paid`: the request
 * was already marked paid, so only "Returned by bank" is offered.
 */
export default function PayoutRequestActions({ payoutId, amountLabel, paid = false }: { payoutId: string; amountLabel: string; paid?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<null | "paid" | "decline" | "reversed">(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("value") ?? "").trim();
    const question =
      mode === "paid"
        ? `Mark ${amountLabel} as paid with reference "${value}"? Only do this after the money has been sent. The organizer is emailed.`
        : mode === "decline"
          ? `Decline this ${amountLabel} request? The money goes back to the organizer's balance and they're emailed.`
          : `Mark this ${amountLabel} payout as returned by the bank? The money goes back to the organizer's balance.`;
    if (!confirm(question)) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/payouts/${payoutId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mode === "paid" ? { action: "paid", reference: value } : { action: mode, reason: value }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Couldn't save it");
    setMode(null);
    router.refresh();
  }

  if (!mode) {
    return (
      <div className="flex flex-wrap gap-2">
        {paid ? (
          <button type="button" onClick={() => setMode("reversed")} className="btn-ghost h-9 px-3 text-xs">
            Returned by bank
          </button>
        ) : (
          <>
            <button type="button" onClick={() => setMode("paid")} className="btn-primary h-9 px-3 text-xs">
              Mark paid
            </button>
            <button type="button" onClick={() => setMode("decline")} className="btn-ghost h-9 px-3 text-xs">
              Decline
            </button>
          </>
        )}
      </div>
    );
  }
  const label = mode === "paid" ? "Bank transfer reference" : mode === "decline" ? "Why it's declined (the organizer sees this)" : "What the bank said";
  return (
    <form onSubmit={save} className="grid w-full gap-2 sm:grid-cols-[1fr_auto]">
      <input name="value" required minLength={mode === "paid" ? 3 : 5} maxLength={mode === "paid" ? 100 : 300} placeholder={label} aria-label={label} className="input h-9 text-sm" autoFocus />
      <div className="flex gap-2">
        <button disabled={loading} className="btn-primary h-9 px-3 text-xs">
          {loading ? "Saving…" : mode === "paid" ? "Mark paid" : mode === "decline" ? "Decline" : "Save"}
        </button>
        <button type="button" onClick={() => setMode(null)} className="btn-ghost h-9 px-3 text-xs">
          Cancel
        </button>
      </div>
      {error && <p className="text-xs text-red-600 sm:col-span-2">{error}</p>}
    </form>
  );
}
