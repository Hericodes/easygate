"use client";

import { useState } from "react";
import type { GuestEmailSummary } from "@/lib/guest-emails";
import { AlertIcon, CircleCheckIcon, MailIcon, RefreshIcon } from "./icons";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/**
 * The emails guests get (registered, reminders, updates, cancelled): how many went out, and any that didn't,
 * with a button to try them again.
 */
export default function GuestEmailsPanel({ eventId, initial }: { eventId: string; initial: GuestEmailSummary }) {
  const [summary, setSummary] = useState(initial);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const failed = summary.problems.filter((p) => p.status === "FAILED");
  const retrying = summary.problems.filter((p) => p.status === "RETRYING");

  async function retry(id?: string) {
    setError("");
    setNote("");
    setBusy(id ?? "all");
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry", ...(id ? { id } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Something went wrong. Please try again.");
      setSummary(data.summary);
      const stillBad = (data.retrying ?? 0) + (data.failed ?? 0);
      setNote(
        data.sent && !stillBad
          ? `Sent ${data.sent === 1 ? "" : `all ${data.sent} `}again.`
          : stillBad
            ? `${data.sent ? `${data.sent} sent. ` : ""}${stillBad} still didn't go out. We'll keep trying for a while.`
            : "Nothing needed sending.",
      );
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="card p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <MailIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-ink">Emails to guests</h2>
          <p className="mt-0.5 text-sm text-muted">
            Guests get an email when they register, a reminder a day before and an hour before, and an email if the time or meeting link
            changes. Emails that don&rsquo;t go through are tried again automatically.
          </p>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Stat label="Sent" value={summary.sent} />
        <Stat label="Waiting" value={summary.waiting} />
        <Stat label="Didn't send" value={summary.failed} bad={summary.failed > 0} />
      </dl>

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{note}</p>}

      {summary.problems.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-emerald-700">
          <CircleCheckIcon className="h-4 w-4" /> No problems with emails.
        </p>
      ) : (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto flex items-center gap-1.5 text-sm font-semibold text-ink">
              <AlertIcon className="h-4 w-4 text-amber-600" />
              {failed.length > 0 && `${failed.length} didn't send`}
              {failed.length > 0 && retrying.length > 0 && " · "}
              {retrying.length > 0 && `${retrying.length} being tried again`}
            </p>
            <button type="button" onClick={() => retry()} disabled={busy !== ""} className="btn-soft h-9 px-3 text-sm">
              <RefreshIcon className={`h-4 w-4 ${busy === "all" ? "animate-spin" : ""}`} /> Try all again
            </button>
          </div>
          <ul className="mt-2 divide-y divide-line">
            {summary.problems.map((p) => (
              <li key={p.id} className="py-3 text-sm sm:flex sm:items-center sm:gap-4">
                <div className="min-w-0 sm:flex-1">
                  <p className="font-semibold text-ink">
                    {p.guestName}
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        p.status === "FAILED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {p.status === "FAILED" ? "Didn't send" : "Trying again"}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted">{p.guestEmail}</p>
                  <p className="text-xs text-muted">
                    {p.label} · {when(p.at)}
                    {p.error && ` · ${p.error}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => retry(p.id)}
                  disabled={busy !== ""}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page disabled:opacity-50 sm:mt-0"
                >
                  <RefreshIcon className={`h-3.5 w-3.5 ${busy === p.id ? "animate-spin" : ""}`} /> Try again
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className={`flex flex-col-reverse rounded-xl px-2 py-2.5 ${bad ? "bg-red-50" : "bg-page"}`}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-lg font-bold ${bad ? "text-red-700" : "text-ink"}`}>{value.toLocaleString()}</dd>
    </div>
  );
}
