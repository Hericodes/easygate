"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Admin: refund a paid order (asks for a reason the buyer sees), or retry one the payment hub didn't accept. */
export default function RefundButton({ orderId, retry = false, checkedIn = 0 }: { orderId: string; retry?: boolean; checkedIn?: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(retry ? "Retry" : "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/orders/${orderId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() || "Refund" }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Refund failed");
    setOpen(false);
    router.refresh();
  }

  if (retry) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button type="button" onClick={send} disabled={loading} className="btn-ghost h-8 px-3 text-xs text-amber-800">
          {loading ? "Trying…" : "Retry refund"}
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost h-8 px-3 text-xs text-red-600">
        Refund
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-xl bg-red-50/60 p-3 sm:w-80">
      {checkedIn > 0 && (
        <p className="text-xs text-amber-900">
          {checkedIn} of these tickets {checkedIn === 1 ? "was" : "were"} already used at the gate.
        </p>
      )}
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={200}
        placeholder="Reason (the buyer sees this)"
        aria-label="Refund reason"
        className="input h-9 text-sm"
        autoFocus
      />
      <div className="flex gap-2">
        <button type="button" onClick={send} disabled={loading || reason.trim().length < 3} className="btn h-8 bg-red-600 px-3 text-xs text-white hover:bg-red-700">
          {loading ? "Refunding…" : "Refund in full"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost h-8 px-3 text-xs">
          Cancel
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
