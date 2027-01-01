"use client";

import { useState } from "react";
import type { GuestView } from "@/lib/event-access";
import { money } from "@/lib/format";
import { DownloadIcon, SendIcon, UsersIcon } from "./icons";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/** A private or code-only event's guests: search, resend a guest's link, remove a guest, export CSV. */
export default function GuestsPanel({ eventId, initial }: { eventId: string; initial: GuestView[] }) {
  const [guests, setGuests] = useState(initial);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const needle = q.trim().toLowerCase();
  const shown = needle ? guests.filter((g) => `${g.name} ${g.email} ${g.phone ?? ""}`.toLowerCase().includes(needle)) : guests;
  const registered = guests.filter((g) => g.status === "CONFIRMED").length;

  async function act(g: GuestView, action: "remove" | "resend") {
    const refund = g.paidKobo > 0 ? ` They paid ${money(g.paidKobo)} and will be refunded in full.` : "";
    if (action === "remove" && !confirm(`Remove ${g.name}? Their guest page stops working straight away and their place frees up.${refund}`)) return;
    setError("");
    setNote("");
    setBusy(g.id);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/registrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, registrationId: g.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Something went wrong. Please try again.");
      setGuests(data.guests);
      setNote(action === "remove" ? `${g.name} was removed${g.paidKobo > 0 ? " and is being refunded" : ""}.` : `Guest link sent to ${g.email}.`);
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted">
          <span className="font-bold text-ink">{registered.toLocaleString()}</span> registered
          {guests.length > registered && ` · ${guests.length - registered} removed`}
        </p>
        {guests.length > 0 && (
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or phone" aria-label="Search guests" className="input w-full py-1.5 text-sm sm:w-64" />
            <a href={`/api/organizer/events/${eventId}/registrations?format=csv`} className="btn-ghost px-3 py-1.5">
              <DownloadIcon className="h-4 w-4" /> CSV
            </a>
          </>
        )}
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{note}</p>}
      {!guests.length ? (
        <div className="py-10 text-center">
          <UsersIcon className="mx-auto h-8 w-8 text-muted" />
          <p className="mt-2 text-sm text-muted">No one has registered yet.</p>
        </div>
      ) : !shown.length ? (
        <p className="py-6 text-center text-sm text-muted">No guests match &ldquo;{q}&rdquo;.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {shown.map((g) => {
            const removed = g.status === "REMOVED";
            return (
              <li key={g.id} className={`py-3 text-sm sm:flex sm:items-center sm:gap-4 ${removed ? "opacity-60" : ""}`}>
                <div className="min-w-0 sm:flex-1">
                  <p className="font-semibold text-ink">
                    {g.name}
                    {removed && <span className="ml-2 rounded-full bg-sand px-2 py-0.5 text-xs font-semibold text-muted">Removed</span>}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {g.email}
                    {g.phone && ` · ${g.phone}`}
                  </p>
                  <p className="text-xs text-muted">
                    Registered {when(g.createdAt)}
                    {g.via && ` · ${g.via}`}
                    {g.paidKobo > 0 && ` · paid ${money(g.paidKobo)}`}
                  </p>
                </div>
                {!removed && (
                  <div className="mt-2 flex items-center gap-1.5 sm:mt-0">
                    <button
                      type="button"
                      disabled={busy !== ""}
                      onClick={() => act(g, "resend")}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page disabled:opacity-50"
                    >
                      <SendIcon className="h-3.5 w-3.5" /> Resend link
                    </button>
                    <button
                      type="button"
                      disabled={busy !== ""}
                      onClick={() => act(g, "remove")}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 ring-1 ring-line hover:bg-red-50 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
