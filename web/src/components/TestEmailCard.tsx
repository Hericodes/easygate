"use client";

import { useState } from "react";
import type { EmailCheck } from "@/lib/email-check";
import { MailIcon } from "./icons";

/** Admin page: send yourself a test email, and see the exact reason if it can't be sent. */
export default function TestEmailCard({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EmailCheck | null>(null);
  const [error, setError] = useState("");

  async function send() {
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const res = await fetch("/api/admin/test-email", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setResult(body);
      else setError(body.error ?? "Something went wrong. Try again.");
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Email check</h2>
          <p className="mt-0.5 break-words text-sm text-muted">Sends a test email to {email} and tells you what went wrong if it fails.</p>
        </div>
        <button type="button" onClick={send} disabled={busy} className="btn-ghost">
          <MailIcon className="h-4 w-4" /> {busy ? "Sending…" : "Send test email"}
        </button>
      </div>
      <div role="status" className="break-words text-sm">
        {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
        {result?.ok && (
          <div className="mt-3 space-y-1 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800">
            <p className="font-semibold">Resend accepted the email.</p>
            <p>Check your inbox and spam folder. If it doesn&apos;t arrive in a few minutes, look for it in Resend under Emails.</p>
            <p className="text-xs">Sent from: {result.from}</p>
          </div>
        )}
        {result?.warning && <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">{result.warning}</p>}
        {result && !result.ok && (
          <div className="mt-3 space-y-1 rounded-xl bg-red-50 px-4 py-3 text-red-800">
            <p className="font-semibold">The email wasn&apos;t sent.</p>
            <p>{result.reason}</p>
            <p>
              <span className="font-semibold">What to do: </span>
              {result.fix}
            </p>
            <p className="text-xs">Sent from: {result.from}</p>
          </div>
        )}
      </div>
    </section>
  );
}
