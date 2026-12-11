"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { money } from "@/lib/format";

/** Admin: approve (refund everything the buyer paid) or decline (with a reason they see) a refund request. */
export default function RefundAskActions({ orderId, amountKobo }: { orderId: string; amountKobo: number }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function decide(approve: boolean) {
    if (approve && !confirm(`Refund ${money(amountKobo)} to the buyer? Their tickets stop working straight away.`)) return;
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/orders/${orderId}/refund-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approve, note: approve ? undefined : note }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return setError(body.error ?? "Didn't work. Try again.");
    router.refresh();
  }

  if (declining) {
    return (
      <div className="w-full max-w-xs space-y-2 text-left">
        <input
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder="Why? The buyer sees this"
          className="input py-2 text-sm"
        />
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setDeclining(false)} disabled={loading} className="btn-ghost px-3 py-1.5 text-xs">
            Back
          </button>
          <button type="button" onClick={() => decide(false)} disabled={loading || note.trim().length < 3} className="btn-primary px-3 py-1.5 text-xs">
            {loading ? "Sending…" : "Decline request"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button type="button" onClick={() => setDeclining(true)} disabled={loading} className="btn-ghost px-3 py-1.5 text-xs">
          Decline
        </button>
        <button type="button" onClick={() => decide(true)} disabled={loading} className="btn-primary px-3 py-1.5 text-xs">
          {loading ? "Refunding…" : `Approve refund`}
        </button>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
