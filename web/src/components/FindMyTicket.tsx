"use client";

import Link from "next/link";
import { useState } from "react";
import type { FoundItems, FoundTicket } from "@/lib/find-ticket";
import { ArrowRightIcon, MailIcon, SearchIcon, TicketIcon, VideoIcon } from "./icons";

type Step = "closed" | "email" | "code" | "found";

/**
 * "Find my ticket" on an event page. Logged in (`mine`): what you have for this event. Otherwise: your email,
 * then a 6-digit code we email you, then your tickets (with QR codes) or guest page appear here.
 */
export default function FindMyTicket({
  slug,
  online,
  loggedIn,
  mine,
}: {
  slug: string;
  /** A code-only event: guests have a registration and a guest page rather than tickets. */
  online: boolean;
  loggedIn: boolean;
  mine: FoundItems | null;
}) {
  const [step, setStep] = useState<Step>("closed");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [found, setFound] = useState<FoundItems | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const thing = online ? "registration" : "ticket";

  async function call(payload: Record<string, string>) {
    setError("");
    setNote("");
    setBusy(true);
    try {
      const res = await fetch(`/api/events/${slug}/find-ticket`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return null;
      }
      return data;
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (await call({ action: "send", email })) {
      setCode("");
      setStep("code");
      if (!e) setNote("New code sent.");
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const data = await call({ action: "verify", email, code });
    if (data) {
      setFound(data);
      setStep("found");
    }
  }

  const has = (f: FoundItems | null) => Boolean(f && (f.tickets.length || f.guestPath));

  return (
    <section id="find-my-ticket" className="card mt-6 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <TicketIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-medium text-ink">
            {step === "closed" && has(mine) ? (online ? "Your registration" : "Your tickets") : `Find my ${thing}`}
          </h2>
          {/* Logged in with something for this event: show it. Otherwise: look it up by email. */}
          {step === "closed" &&
            (has(mine) ? (
              <p className="mt-0.5 text-sm text-muted">Here&apos;s what you have for this event.</p>
            ) : (
              <p className="mt-0.5 text-sm text-muted">
                {mine ? `Got a ${thing} with another email? Find it here.` : `Already have a ${thing}? See it here without logging in.`}
              </p>
            ))}
        </div>
        {!has(mine) && step === "closed" && (
          <button type="button" onClick={() => setStep("email")} className="btn-soft h-10 shrink-0 px-4 text-sm">
            <SearchIcon className="h-4 w-4" /> Find it
          </button>
        )}
      </div>

      {mine && step === "closed" && has(mine) && <Results items={mine} linkTickets />}

      {step === "email" && (
        <form onSubmit={sendCode} className="mt-4 space-y-3">
          <label className="label" htmlFor="find-email">The email you used</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="find-email"
              type="email"
              required
              maxLength={200}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input min-w-0 flex-1"
              placeholder="you@example.com"
            />
            <button disabled={busy} className="btn-primary shrink-0 px-5 py-3">{busy ? "Sending…" : "Send me a code"}</button>
          </div>
          <p className="text-xs text-muted">We&apos;ll email you a 6-digit code to prove it&apos;s your email. This keeps your ticket safe.</p>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verify} className="mt-4 space-y-3">
          <p className="flex items-start gap-2 rounded-xl bg-page px-3 py-2.5 text-sm text-muted ring-1 ring-line">
            <MailIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <span>
              We&apos;ve emailed <span className="font-semibold text-ink">{email}</span>. If it has a {thing} for this event, the email has
              a 6-digit code; if not, it tells you so. It can take a minute; check spam too.
            </span>
          </p>
          <label className="label" htmlFor="find-code">Code</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="find-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="input min-w-0 flex-1 text-center font-mono text-lg tracking-[0.4em]"
              placeholder="000000"
            />
            <button disabled={busy} className="btn-primary shrink-0 px-5 py-3">{busy ? "Checking…" : `Show my ${thing}`}</button>
          </div>
          <p className="flex flex-wrap gap-x-4 text-xs">
            <button type="button" disabled={busy} onClick={() => sendCode()} className="font-semibold text-brand-700 underline">Send a new code</button>
            <button type="button" onClick={() => (setStep("email"), setError(""), setNote(""))} className="font-semibold text-muted underline">
              Use another email
            </button>
          </p>
        </form>
      )}

      {step === "found" && found && (
        has(found) ? (
          <>
            <Results items={found} linkTickets={false} />
            {!loggedIn && (
              <p className="mt-4 text-xs text-muted">
                Save a screenshot of your QR code, or{" "}
                <Link href="/signup?next=/tickets" className="font-semibold text-brand-700 underline">create an account with {email}</Link>{" "}
                to keep your {online ? "events" : "tickets"} in My Tickets.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 text-sm text-muted">There&apos;s nothing for this event on {email} any more.</p>
        )
      )}

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {note && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{note}</p>}
    </section>
  );
}

const BADGE: Record<FoundTicket["status"], [string, string]> = {
  valid: ["bg-emerald-50 text-emerald-700", "Valid"],
  used: ["bg-sand text-muted", "Used"],
  refunded: ["bg-red-50 text-red-700", "Refunded"],
};

/** Tickets (QR codes when shown after a code, View ticket links when logged in) and the guest page. */
export function Results({ items, linkTickets }: { items: FoundItems; linkTickets: boolean }) {
  return (
    <div className="mt-4 space-y-3">
      {items.guestPath && (
        <a href={items.guestPath} className="btn-primary w-full py-3">
          <VideoIcon className="h-4 w-4" /> Open my guest page
        </a>
      )}
      {items.tickets.length > 0 && (
        <ul className={linkTickets ? "divide-y divide-line rounded-xl ring-1 ring-line" : "grid gap-3 sm:grid-cols-2"}>
          {items.tickets.map((t) => {
            const [cls, label] = BADGE[t.status];
            return linkTickets ? (
              <li key={t.code}>
                <Link href={`/tickets/${t.code}`} className="flex items-center gap-3 px-3 py-3 text-sm hover:bg-page">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{t.typeName}</span>
                  <span className="hidden font-mono text-xs text-muted sm:inline">{t.code}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-ink">
                    View <ArrowRightIcon className="h-3.5 w-3.5" />
                  </span>
                </Link>
              </li>
            ) : (
              <li key={t.code} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-line">
                {t.qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.qr} alt={`QR code for ticket ${t.code}`} className="h-28 w-28 shrink-0 rounded-lg bg-white" />
                ) : (
                  <span className="grid h-28 w-28 shrink-0 place-items-center rounded-lg bg-page text-xs text-muted">No QR</span>
                )}
                <div className="min-w-0 text-sm">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>
                  <p className="mt-1.5 font-semibold text-ink">{t.typeName}</p>
                  <p className="font-mono text-xs tracking-wider text-muted">{t.code}</p>
                  {t.status === "valid" && <p className="mt-1 text-xs text-muted">Show this QR code at the gate.</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
