"use client";

import { useState } from "react";
import { MailIcon } from "./icons";

/** "Lost your guest link?": enter your email and we send the links again. The answer is the same whether or not you're registered. */
export default function GuestResendForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/guest/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "Something went wrong. Please try again.");
      else setSent(true);
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="card p-5 text-left" role="status">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
          <MailIcon className="h-5 w-5" />
        </span>
        <h2 className="mt-3 text-xl font-medium">Check your email</h2>
        <p className="mt-1 text-sm text-muted">
          If <span className="font-semibold text-ink">{email}</span> is registered for any upcoming events, an email with their links is on the way. Check your spam folder too.
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="card space-y-3 p-5 text-left">
      <label className="label" htmlFor="resend-email">The email you registered with</label>
      <input id="resend-email" type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <button disabled={busy} className="btn-primary w-full py-3">{busy ? "Sending…" : "Email me my events"}</button>
    </form>
  );
}
