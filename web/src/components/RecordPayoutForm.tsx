"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Admin: record money sent to an organizer by bank transfer. */
export default function RecordPayoutForm({ organizerId, suggestedNaira }: { organizerId: string; suggestedNaira: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!confirm(`Record a payout of ₦${Number(f.amountNaira).toLocaleString()}? The organizer is emailed.`)) return;
    setLoading(true);
    setError("");
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizerId, ...f }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Couldn't record it");
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost h-9 px-3 text-xs">
        Record payout
      </button>
    );
  }
  return (
    <form onSubmit={save} className="grid w-full gap-2 sm:grid-cols-[8rem_1fr_1fr_auto]">
      <input name="amountNaira" type="number" min={1} step="0.01" required defaultValue={suggestedNaira > 0 ? suggestedNaira : ""} placeholder="₦ amount" aria-label="Amount in naira" className="input h-9 text-sm" />
      <input name="reference" maxLength={100} placeholder="Bank reference" aria-label="Bank reference" className="input h-9 text-sm" />
      <input name="note" maxLength={300} placeholder="Note (optional)" aria-label="Note" className="input h-9 text-sm" />
      <div className="flex gap-2">
        <button disabled={loading} className="btn-primary h-9 px-3 text-xs">
          {loading ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost h-9 px-3 text-xs">
          Cancel
        </button>
      </div>
      {error && <p className="text-xs text-red-600 sm:col-span-4">{error}</p>}
    </form>
  );
}
