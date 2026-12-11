"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BanIcon, CheckIcon, XIcon } from "./icons";

/**
 * Admin actions on an event: approve, reject / take down (with a reason the organizer sees),
 * mark an edited event as checked, or cancel it and refund every buyer.
 */
export default function EventReviewActions({
  id,
  status,
  sold,
  ended = false,
  edited = false,
}: {
  id: string;
  status: string;
  sold: number;
  ended?: boolean;
  edited?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "reject" | "cancel">("idle");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function send(action: "APPROVE" | "REJECT") {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/events/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note: note.trim() || undefined }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Something went wrong");
    setMode("idle");
    setNote("");
    router.refresh();
  }

  async function cancel() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/organizer/events/${id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: note.trim() }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Couldn't cancel");
    setMode("idle");
    router.refresh();
  }

  if (mode !== "idle") {
    const cancelling = mode === "cancel";
    return (
      <div className="w-full space-y-2">
        {cancelling ? (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-900">
            Cancelling stops sales, voids every ticket and refunds all {sold > 0 ? `${sold} sold ticket${sold === 1 ? "" : "s"}` : "buyers"} in full.
            Everyone is emailed. This can&apos;t be undone.
          </p>
        ) : (
          status === "APPROVED" &&
          sold > 0 && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {sold} ticket{sold === 1 ? " has" : "s have"} been sold. Taking it down only hides the event; tickets still work and
              nobody is refunded. To refund everyone, cancel it instead.
            </p>
          )
        )}
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder={cancelling ? "Reason (ticket holders see this)" : "Reason (shown to the organizer)"}
          aria-label="Reason"
          className="input"
          autoFocus
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={loading || (cancelling && note.trim().length < 5)}
            onClick={() => (cancelling ? cancel() : send("REJECT"))}
            className="btn bg-red-600 text-white hover:bg-red-700"
          >
            {cancelling ? "Cancel and refund everyone" : status === "APPROVED" ? "Take down" : "Reject"}
          </button>
          <button type="button" disabled={loading} onClick={() => setMode("idle")} className="btn-ghost">
            Back
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {status !== "APPROVED" && (
        <button type="button" disabled={loading} onClick={() => send("APPROVE")} className="btn-primary">
          <CheckIcon className="h-4 w-4" strokeWidth={2.6} /> Approve
        </button>
      )}
      {status === "APPROVED" && edited && (
        <button type="button" disabled={loading} onClick={() => send("APPROVE")} className="btn-primary">
          <CheckIcon className="h-4 w-4" strokeWidth={2.6} /> Changes look fine
        </button>
      )}
      <button type="button" disabled={loading} onClick={() => setMode("reject")} className="btn-ghost text-red-600">
        <XIcon className="h-4 w-4" /> {status === "APPROVED" ? "Take down" : status === "REJECTED" ? "Update reason" : "Reject"}
      </button>
      {status === "APPROVED" && !ended && (
        <button type="button" disabled={loading} onClick={() => setMode("cancel")} className="btn-ghost text-red-600">
          <BanIcon className="h-4 w-4" /> Cancel & refund
        </button>
      )}
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
    </div>
  );
}
