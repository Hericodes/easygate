"use client";

import { useState } from "react";

export default function ResetPasswordForm({ token }: { token: string }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setError("");
    if (f.password !== f.confirm) return setError("The passwords don't match");
    setLoading(true);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: f.password }),
    });
    if (!res.ok) {
      setLoading(false);
      return setError((await res.json()).error ?? "Something went wrong. Please try again.");
    }
    // Signed in now; a full load makes the header pick that up.
    window.location.href = "/account?reset=1";
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm new password</label>
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </div>
      {error && <p className="animate-pop rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={loading} className="btn-primary w-full py-3">
        {loading ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
