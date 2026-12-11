"use client";

import Link from "next/link";
import { useState } from "react";
import { MailIcon } from "./icons";

export default function ForgotPasswordForm({ initialEmail = "" }: { initialEmail?: string }) {
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "");
    setError("");
    setLoading(true);
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? "Something went wrong. Please try again.");
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <div className="flex gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <MailIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            If <span className="font-semibold">{sentTo}</span> has a Look4Event account, a reset link is on its way. It works
            for 1 hour. Check your spam folder if you don&apos;t see it in a few minutes.
          </p>
        </div>
        <Link href="/login" className="btn-ghost w-full py-3">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" defaultValue={initialEmail} className="input" />
      </div>
      {error && <p className="animate-pop rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={loading} className="btn-primary w-full py-3">
        {loading ? "Sending…" : "Send reset link"}
      </button>
      <p className="text-center text-sm text-muted">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
