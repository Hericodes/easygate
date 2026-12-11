"use client";

import Link from "next/link";
import { useState } from "react";
import { SendIcon } from "./icons";

/** "Send to a friend": moves the ticket to another account. Asks for confirmation first. */
export default function TransferTicket({ code, eventTitle }: { code: string; eventTitle: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function send() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/tickets/${code}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const body = await res.json();
    setLoading(false);
    if (!res.ok) {
      setConfirming(false);
      return setError(body.error ?? "Couldn't send the ticket. Try again.");
    }
    setSentTo(body.to);
  }

  if (sentTo) {
    return (
      <div className="card p-5 text-sm">
        <p className="font-semibold text-ink">Sent to {sentTo}</p>
        <p className="mt-1 text-muted">It&apos;s in their My Tickets now, and we emailed them. This QR code no longer works.</p>
        <Link href="/tickets" className="btn-primary mt-4 w-full">
          Back to my tickets
        </Link>
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost w-full py-3">
        <SendIcon className="h-4 w-4" /> Send to a friend
      </button>
    );
  }

  return (
    <div className="card space-y-3 p-5">
      <div>
        <h2 className="font-bold text-ink">Send this ticket to a friend</h2>
        <p className="mt-0.5 text-sm text-muted">
          They need a Look4Event account. The ticket moves to them with a new QR code, and yours stops working.
        </p>
      </div>
      {!confirming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            setConfirming(true);
          }}
          className="space-y-3"
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Their email address"
            aria-label="Friend's email address"
            autoComplete="off"
            className="input"
          />
          <div className="flex gap-2">
            <button className="btn-primary flex-1">Continue</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Send your {eventTitle} ticket to <span className="font-semibold">{email}</span>? You can&apos;t undo this.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={send} disabled={loading} className="btn-primary flex-1">
              {loading ? "Sending…" : "Yes, send it"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={loading} className="btn-ghost">
              Back
            </button>
          </div>
        </div>
      )}
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
