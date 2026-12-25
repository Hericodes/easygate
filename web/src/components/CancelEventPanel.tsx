"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BanIcon } from "./icons";

/** Cancel an event: refunds everyone. Two steps, with the consequences spelled out. */
export default function CancelEventPanel({ eventId, paidOrders, title }: { eventId: string; paidOrders: number; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/organizer/events/${eventId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Couldn't cancel the event");
    // Back to the event, which shows the cancellation and its refunds.
    router.push(`/organizer/events/${eventId}`);
    router.refresh();
  }

  return (
    <section className="rounded-2xl border border-red-200 bg-red-50/50 p-5">
      <h2 className="flex items-center gap-2 font-bold text-red-800">
        <BanIcon className="h-4 w-4" /> Cancel this event
      </h2>
      <p className="mt-1 text-sm text-red-900/80">
        Ticket sales stop, every ticket stops working, and{" "}
        {paidOrders > 0
          ? `all ${paidOrders.toLocaleString()} paid order${paidOrders === 1 ? " is" : "s are"} refunded in full. Refunds come out of your earnings.`
          : "anyone who gets a ticket from now on is refunded."}{" "}
        Everyone with a ticket is emailed. This can&apos;t be undone.
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost mt-3 border-red-200 text-red-700">
          Cancel event…
        </button>
      ) : (
        <div className="mt-3 space-y-3">
          <div>
            <label className="label" htmlFor="cancel-reason">Why? (ticket holders see this)</label>
            <input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="input" placeholder="e.g. The venue is no longer available" />
          </div>
          <div>
            <label className="label" htmlFor="cancel-confirm">
              Type <span className="font-mono">CANCEL</span> to confirm
            </label>
            <input id="cancel-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} className="input" autoComplete="off" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={cancel}
              disabled={loading || typed.trim().toUpperCase() !== "CANCEL" || reason.trim().length < 5}
              className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
            >
              {loading ? "Cancelling…" : `Cancel ${title} and refund everyone`}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
              Keep the event
            </button>
          </div>
          {error && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-800">{error}</p>}
        </div>
      )}
    </section>
  );
}
