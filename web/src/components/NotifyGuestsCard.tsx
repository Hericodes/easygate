"use client";

import { useState } from "react";
import { SendIcon } from "./icons";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/**
 * "Email guests": tells every registered guest there's something new on their guest page. The email lists the
 * titles of what's open now; the files and links themselves stay on the guest page.
 */
export default function NotifyGuestsCard({ eventId, guests, lastSentAt }: { eventId: string; guests: number; lastSentAt: string | null }) {
  const [last, setLast] = useState(lastSentAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  async function send() {
    if (!confirm(`Email all ${guests.toLocaleString()} guest${guests === 1 ? "" : "s"} that there's something new on their guest page?`)) return;
    setError("");
    setNote("");
    setBusy(true);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "materials" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Something went wrong. Please try again.");
      setLast(data.summary?.lastMaterialsEmailAt ?? new Date().toISOString());
      const notYet = (data.retrying ?? 0) + (data.failed ?? 0);
      setNote(
        notYet
          ? `Sent to ${data.sent} guest${data.sent === 1 ? "" : "s"}. ${notYet} didn't go through yet; we'll keep trying. See Guests for details.`
          : `Sent to ${data.guests} guest${data.guests === 1 ? "" : "s"}.`,
      );
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h2 className="font-bold text-ink">Let guests know</h2>
        <p className="mt-0.5 text-sm text-muted">
          {guests
            ? "Added or changed something? Email your guests so they check their guest page. Things that open later aren't included until they open."
            : "Once people register, you can email them here when you add something."}
        </p>
        {last && <p className="mt-1 text-xs text-muted">Last emailed {when(last)}</p>}
        {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
        {note && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{note}</p>}
      </div>
      <button type="button" onClick={send} disabled={busy || !guests} className="btn-primary h-11 shrink-0 px-5 text-sm">
        <SendIcon className="h-4 w-4" /> {busy ? "Sending…" : "Email guests"}
      </button>
    </section>
  );
}
