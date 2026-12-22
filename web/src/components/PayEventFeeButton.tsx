"use client";

import { useState } from "react";
import { LockIcon } from "./icons";

/** Starts the N500 free-event fee payment (Avenz Lab checkout, or the dev mock). */
export default function PayEventFeeButton({ eventId, label }: { eventId: string; label: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={loading}
        onClick={async () => {
          setLoading(true);
          setError("");
          const res = await fetch(`/api/organizer/events/${eventId}/activate`, { method: "POST" });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.redirectUrl) return void (window.location.href = body.redirectUrl);
          setLoading(false);
          setError(body.error ?? "Couldn't start the payment. Try again.");
        }}
        className="btn-primary h-10 px-4 text-sm"
      >
        <LockIcon className="h-4 w-4" /> {loading ? "Opening checkout…" : label}
      </button>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
