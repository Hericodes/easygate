"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { money } from "@/lib/format";
import { REASONS } from "@/lib/refund-reasons";
import { CircleCheckIcon } from "./icons";

/** "Ask for a refund" on an order whose event changed: pick a reason, send it for an admin to approve. */
export default function RefundAskButton({ reference, amountKobo, compact = false }: { reference: string; amountKobo: number; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${encodeURIComponent(reference)}/refund-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, details: details.trim() || undefined }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return setError(body.error ?? "Couldn't send it. Try again.");
    setSent(true);
    router.refresh();
  }

  if (sent) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-left text-sm text-emerald-800">
        <CircleCheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
        Request sent. We&apos;ll email you our answer, usually within a day. Your tickets keep working until then.
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={compact ? "text-xs font-semibold text-brand-600 hover:underline" : "btn-ghost w-full py-3"}>
        Ask for a refund
      </button>
    );
  }

  return (
    <form onSubmit={send} className="space-y-3 rounded-xl border border-line bg-paper p-4 text-left">
      <div>
        <p className="font-semibold text-ink">Ask for a refund</p>
        <p className="text-xs text-muted">If it&apos;s approved, you get back everything you paid: {money(amountKobo)}, service fee included.</p>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="sr-only">Why?</legend>
        {REASONS.map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-sand/60">
            <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-brand-600" required />
            {r}
          </label>
        ))}
      </fieldset>
      <textarea
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        maxLength={300}
        rows={2}
        placeholder="Anything else we should know? (optional)"
        className="input py-2 text-sm"
      />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} disabled={loading} className="btn-ghost">
          Cancel
        </button>
        <button disabled={loading || !reason} className="btn-primary flex-1">
          {loading ? "Sending…" : "Send request"}
        </button>
      </div>
    </form>
  );
}
