"use client";

import Link from "next/link";
import { useState } from "react";
import type { DeletionCheck } from "@/lib/delete-account";

async function post(url: string, body: object = {}) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

export default function DeleteAccountForm({ check }: { check: DeletionCheck }) {
  const [sentTo, setSentTo] = useState("");
  const [secret, setSecret] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byPassword = check.method === "password";

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
      return;
    }
    setBusy(false);
  };
  const sendCode = () => run(async () => setSentTo((await post("/api/account/delete/code")).sentTo));
  const remove = () =>
    run(async () => {
      await post("/api/account/delete", byPassword ? { password: secret } : { code: secret });
      window.location.href = "/delete-account?done=1";
    });

  if (check.blockers.length) {
    return (
      <>
        <h2 className="text-2xl font-medium">Finish this first</h2>
        <ul className="mt-4 divide-y divide-line">
          {check.blockers.map((b) => (
            <li key={b.text} className="py-3 text-sm">
              <p>{b.text}</p>
              <Link href={b.href} className="mt-1 inline-block font-semibold text-brand-600 hover:text-brand-800">{b.label}</Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void (byPassword || sentTo ? remove() : sendCode());
      }}
      className="space-y-4"
    >
      <h2 className="text-2xl font-medium">Confirm it&apos;s you</h2>
      {check.warnings.map((w) => (
        <p key={w} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{w}</p>
      ))}
      {byPassword ? (
        <div>
          <label className="label" htmlFor="deletePassword">Your password</label>
          <input id="deletePassword" type="password" required autoComplete="current-password" className="input" value={secret} onChange={(e) => setSecret(e.target.value)} />
          <Link href="/forgot-password" className="mt-2 inline-block text-sm font-semibold text-brand-600">Forgot your password?</Link>
        </div>
      ) : sentTo ? (
        <div>
          <label className="label" htmlFor="deleteCode">6-digit code sent to {sentTo}</label>
          <input id="deleteCode" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} className="input" value={secret} onChange={(e) => setSecret(e.target.value.replace(/\D/g, ""))} />
          <button type="button" disabled={busy} onClick={() => void sendCode()} className="mt-2 text-sm font-semibold text-brand-600">Send a new code</button>
        </div>
      ) : (
        <p className="text-sm text-muted">We&apos;ll email a 6-digit code to {check.email} to check it&apos;s you.</p>
      )}
      {(byPassword || sentTo) && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" required checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
          I understand that my account is deleted for good and can&apos;t be brought back.
        </label>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {byPassword || sentTo ? (
        <button disabled={busy || !sure || !secret} className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      ) : (
        <button disabled={busy} className="btn-primary">{busy ? "Sending…" : "Send me a code"}</button>
      )}
    </form>
  );
}
