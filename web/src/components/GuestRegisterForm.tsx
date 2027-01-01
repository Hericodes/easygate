"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/format";
import { buyerPrice } from "@/lib/pricing";
import { CheckIcon, KeyIcon, MailIcon, UserIcon } from "./icons";
import VerifyEmailNotice from "./VerifyEmailNotice";

type Mode = { kind: "invite"; token: string } | { kind: "code"; slug: string; initialCode?: string };
type GuestTicket = { id: string; name: string; priceKobo: number; left: number };
/** The logged-in account, if any: it registers in one tap with its own name and email. */
export type GuestAccount = { name: string; email: string; verified: boolean };

/**
 * Registration for a private (invite link) or code-only event. Logged in: one tap, with the account's name and
 * email (and it shows in My Tickets). Not logged in: name, email and an optional phone, no account needed,
 * unless the organizer requires one (`needsAccount`). Code-only events ask for the code first. On success the
 * guest goes straight to their guest page; an email that's already registered gets "Check your email" (the link
 * is re-sent, never shown), or, logged in with that verified email, goes straight to its guest page.
 * Paid places need an account: the guest logs in, pays, and lands on their guest page once the payment is confirmed.
 * `returnTo` is this page, to come back to after logging in.
 */
export default function GuestRegisterForm({
  mode,
  ticketTypes,
  organizerName,
  defaultEmail = "",
  account = null,
  needsAccount = false,
  returnTo,
  paymentFailed = false,
}: {
  mode: Mode;
  ticketTypes: GuestTicket[];
  organizerName: string;
  defaultEmail?: string;
  account?: GuestAccount | null;
  needsAccount?: boolean;
  returnTo: string;
  /** Back from a payment that didn't go through. */
  paymentFailed?: boolean;
}) {
  const [code, setCode] = useState(mode.kind === "code" ? (mode.initialCode ?? "") : "");
  const [codeOk, setCodeOk] = useState(mode.kind === "invite");
  const [ticketTypeId, setTicketTypeId] = useState(ticketTypes.find((t) => t.left > 0)?.id ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const chosen = ticketTypes.find((t) => t.id === ticketTypeId);
  const paid = ticketTypes.some((t) => t.priceKobo > 0);
  const total = chosen ? buyerPrice(chosen.priceKobo) : 0;

  async function post(url: string, body: unknown) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

  async function checkCode(e: React.FormEvent) {
    e.preventDefault();
    if (mode.kind !== "code") return;
    const ok = await post(`/api/events/${mode.slug}/access-code`, { code });
    if (ok) setCodeOk(true);
  }

  async function register(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const data = await post("/api/register", {
      ...(mode.kind === "invite" ? { invite: mode.token } : { slug: mode.slug, code }),
      ticketTypeId: ticketTypeId || null,
      ...(account ? {} : { name: f.name, email: f.email }),
      phone: f.phone || null,
    });
    if (!data) return;
    if (data.payUrl) {
      window.location.href = data.payUrl;
      return;
    }
    if (data.guestPath) {
      window.location.href = data.guestPath;
      return;
    }
    setSentTo(data.email ?? f.email);
  }

  // After logging in, come back here (with the code, so it needn't be typed again).
  const back = mode.kind === "code" && codeOk && code.trim() ? `${returnTo}?code=${encodeURIComponent(code.trim())}` : returnTo;
  const loginHref = `/login?next=${encodeURIComponent(back)}`;
  const signupHref = `/signup?next=${encodeURIComponent(back)}`;

  const failedNotice = paymentFailed && (
    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
      The payment didn&apos;t go through, so you don&apos;t have a place yet. You can try again.
    </p>
  );

  // Paid places ask for the log in on the form itself, next to the price.
  if (needsAccount && !account && !paid) {
    return (
      <div className="card p-5">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <UserIcon className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-xl font-medium">Log in to register</h2>
        <p className="mt-1 text-sm text-muted">
          {organizerName} asks guests to register with a Look4Event account. It&apos;s free, and the event then shows in My Tickets and
          the app.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Link href={loginHref} className="btn-primary py-3">Log in</Link>
          <Link href={signupHref} className="btn-ghost py-3">Create an account</Link>
        </div>
      </div>
    );
  }

  if (needsAccount && account && !account.verified) {
    return (
      <div className="card space-y-3 p-5">
        <h2 className="text-xl font-medium">Confirm your email to register</h2>
        <p className="text-sm text-muted">{organizerName} asks guests to register with a confirmed email. Open the link we sent you, then come back to this page.</p>
        <VerifyEmailNotice email={account.email} />
      </div>
    );
  }

  if (sentTo) {
    return (
      <div className="card p-5" role="status">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <MailIcon className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-xl font-medium">Check your email</h2>
        <p className="mt-1 text-sm text-muted">
          We&apos;ve sent the guest link to <span className="font-semibold text-ink">{sentTo}</span>. It can take a minute; check your spam folder too.
        </p>
      </div>
    );
  }

  if (!codeOk) {
    return (
      <form onSubmit={checkCode} className="card p-5">
        <h2 className="text-xl font-medium">Register</h2>
        <p className="mt-1 text-sm text-muted">You need an access code from the organizer to register.</p>
        <label className="label mt-4" htmlFor="access-code">Access code</label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <KeyIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="access-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              required
              placeholder="e.g. TEAM2027"
              className="input pl-9 font-mono uppercase"
            />
          </div>
          <button disabled={busy} className="btn-primary shrink-0 px-5">{busy ? "Checking…" : "Continue"}</button>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
        <p className="mt-4 text-sm text-muted">
          Already registered?{" "}
          <Link href="/guest" className="font-semibold text-brand-700 underline">Get your guest link</Link>
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={register} className="card space-y-4 p-5">
      <div>
        <h2 className="text-xl font-medium">{paid ? "Get your place" : "Register"}</h2>
        {mode.kind === "code" ? (
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-emerald-700">
            <CheckIcon className="h-4 w-4" /> Code <span className="font-mono font-semibold">{code.trim().toUpperCase()}</span> accepted
            <button type="button" onClick={() => setCodeOk(false)} className="ml-1 text-xs font-semibold text-muted underline">
              Change
            </button>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            {paid ? "Pay for your place and you'll get the meeting link straight after." : account ? "One tap and you're in. It shows in My Tickets." : "No account needed. You'll get the meeting link straight after."}
          </p>
        )}
      </div>
      {failedNotice}
      {ticketTypes.length > 1 && (
        <fieldset>
          <legend className="label">Register as</legend>
          <div className="grid gap-2">
            {ticketTypes.map((t) => (
              <label
                key={t.id}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm ring-1 ${ticketTypeId === t.id ? "bg-brand-50 ring-brand-300" : "ring-line"} ${t.left <= 0 ? "opacity-50" : ""}`}
              >
                <span className="flex items-center gap-2">
                  <input type="radio" name="ticket" checked={ticketTypeId === t.id} disabled={t.left <= 0} onChange={() => setTicketTypeId(t.id)} />
                  <span className="font-semibold">{t.name}</span>
                </span>
                <span className="text-xs text-muted">{t.left <= 0 ? "Full" : t.priceKobo > 0 ? money(buyerPrice(t.priceKobo)) : "Free"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {paid && chosen && (
        <dl className="space-y-1.5 rounded-xl bg-page px-3 py-3 text-sm ring-1 ring-line">
          <div className="flex justify-between gap-3 text-muted">
            <dt>1 × {chosen.name}</dt>
            <dd className="tabular-nums">{money(chosen.priceKobo)}</dd>
          </div>
          <div className="flex justify-between gap-3 text-muted">
            <dt>Service fee</dt>
            <dd className="tabular-nums">{money(total - chosen.priceKobo)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold text-ink">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(total)}</dd>
          </div>
        </dl>
      )}
      {account ? (
        <div className="flex items-center gap-3 rounded-xl bg-page px-3 py-3 ring-1 ring-line">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
            <UserIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold text-ink">{account.name}</p>
            <p className="truncate text-xs text-muted">{account.email}</p>
          </div>
          <Link href={loginHref} className="shrink-0 text-xs font-semibold text-muted underline">Not you?</Link>
        </div>
      ) : paid ? (
        <div>
          <p className="text-sm text-muted">Log in to pay, so your place, receipt and any refund stay with you. An account is free.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Link href={loginHref} className="btn-primary py-3">Log in to pay</Link>
            <Link href={signupHref} className="btn-ghost py-3">Create an account</Link>
          </div>
        </div>
      ) : (
        <>
          <div>
            <label className="label" htmlFor="guest-name">Full name</label>
            <input id="guest-name" name="name" required minLength={2} maxLength={100} autoComplete="name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="guest-email">Email</label>
            <input id="guest-email" name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={defaultEmail} className="input" />
            <p className="mt-1 text-xs text-muted">We send your guest link here.</p>
          </div>
          <div>
            <label className="label" htmlFor="guest-phone">
              Phone <span className="font-normal text-muted">(optional)</span>
            </label>
            <input id="guest-phone" name="phone" type="tel" maxLength={30} autoComplete="tel" className="input" />
          </div>
        </>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {(account || !paid) && (
        <button disabled={busy || !ticketTypeId} className="btn-primary w-full py-3">
          {paid ? (busy ? "Opening payment…" : `Pay ${money(total)}`) : busy ? "Registering…" : "Register"}
        </button>
      )}
      {!account && !paid && (
        <p className="text-center text-sm text-muted">
          Already registered?{" "}
          <Link href="/guest" className="font-semibold text-brand-700 underline">Get your guest link</Link>
          <span className="block">
            Have an account?{" "}
            <Link href={loginHref} className="font-semibold text-brand-700 underline">Log in to register in one tap</Link>
          </span>
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted">
        Your name{account ? " and email" : ", email and phone"} go to {organizerName}, the organizer, to manage the guest list and contact you about this event.
        Look4Event uses them to send your guest link and event emails. Other guests can&apos;t see them.{" "}
        <Link href="/privacy" className="underline">Privacy policy</Link>
      </p>
    </form>
  );
}
