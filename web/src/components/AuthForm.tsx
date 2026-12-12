"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "./Logo";
import { LockIcon, TicketIcon, ZapIcon } from "./icons";

const GOOGLE_ERRORS: Record<string, string> = {
  "google-cancelled": "Google sign-in was cancelled.",
  "google-expired": "Google sign-in timed out. Please try again.",
  "google-failed": "We couldn't sign you in with Google. Please try again.",
  "google-not-configured": "Google sign-in isn't set up yet. Use your email and password.",
};

const PERKS = [
  { Icon: TicketIcon, text: "Tickets for every OOU party, concert and program" },
  { Icon: ZapIcon, text: "Pay in seconds, get a QR code instantly" },
  { Icon: LockIcon, text: "Secure checkout with Paystack" },
];

export default function AuthForm({
  mode,
  googleEnabled,
  campuses = [],
}: {
  mode: "login" | "signup";
  googleEnabled: boolean;
  /** Shown as a picker on sign-up when there's more than one campus. */
  campuses?: { code: string; name: string }[];
}) {
  const params = useSearchParams();
  const rawNext = params.get("next") ?? "";
  // Only allow same-site paths, so ?next= can't bounce users to another site.
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const [error, setError] = useState(GOOGLE_ERRORS[params.get("error") ?? ""] ?? "");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const form = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = await res.json();
    if (!res.ok) {
      setLoading(false);
      return setError(body.error);
    }
    // The session cookie is now set (signup logs you in too). A full page load
    // makes the whole site, including the header, pick up the signed-in state.
    window.location.href = next;
  }

  return (
    <div className="animate-fade-up mx-auto grid max-w-5xl overflow-hidden rounded-2xl border border-line bg-paper lg:grid-cols-[1fr_1.05fr]">
      {/* Brand panel (large screens) */}
      <div className="hero-surface grain hidden p-10 text-page lg:flex lg:flex-col lg:justify-between">
        <Wordmark light tagline className="h-20" />
        <div>
          <p className="font-display text-5xl font-medium leading-[1.05]">
            {mode === "login" ? (
              <>
                Welcome <em className="font-normal text-[#e8c99b]">back.</em>
              </>
            ) : (
              <>
                Your OOU plans <em className="font-normal text-[#e8c99b]">start here.</em>
              </>
            )}
          </p>
          <p className="mt-4 max-w-sm text-page/65">
            {mode === "login"
              ? "Your tickets and events, all in one place."
              : "Discover what's on at OOU and never miss a good event."}
          </p>
        </div>
        <ul className="space-y-3 border-t border-page/15 pt-6 text-sm text-page/80">
          {PERKS.map(({ Icon, text }) => (
            <li key={text} className="flex items-center gap-3">
              <Icon className="h-4 w-4 text-[#e8c99b]" />
              {text}
            </li>
          ))}
        </ul>
      </div>

      {/* Form */}
      <div className="p-6 sm:p-10">
        <h1 className="text-4xl font-medium">
          {mode === "login" ? "Log in" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {mode === "login"
            ? "Get tickets and see your passes."
            : "It takes 30 seconds. Then grab your first ticket to OOU events."}
        </p>

        {googleEnabled && (
          <>
            {/* Plain link (not fetch): the browser must navigate to Google. */}
            <a href={`/api/auth/google?next=${encodeURIComponent(next)}`} className="btn-ghost mt-6 w-full py-3">
              <GoogleIcon />
              Continue with Google
            </a>
            <div className="my-5 flex items-center gap-3 text-xs uppercase text-muted">
              <span className="h-px flex-1 bg-sand" />
              or with email
              <span className="h-px flex-1 bg-sand" />
            </div>
          </>
        )}

        <form onSubmit={onSubmit} className={`${googleEnabled ? "" : "mt-6 "}space-y-4`}>
          {mode === "signup" && (
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" name="name" required autoComplete="name" className="input" />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" className="input" />
          </div>
          {mode === "signup" && campuses.length > 1 && (
            <div>
              <label className="label" htmlFor="campus">Your campus</label>
              <select id="campus" name="campus" className="input" defaultValue={campuses[0].code}>
                {campuses.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label className="label" htmlFor="password">Password</label>
              {mode === "login" && (
                <Link href="/forgot-password" className="text-xs font-semibold text-brand-600 hover:underline">
                  Forgot password?
                </Link>
              )}
            </div>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="input"
            />
          </div>
          {error && <p className="animate-pop rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button disabled={loading} className="btn-primary w-full py-3">
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                Please wait…
              </>
            ) : mode === "login" ? (
              "Log in"
            ) : (
              "Create account"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          {mode === "login" ? (
            <>
              New here?{" "}
              <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-600 hover:underline">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-brand-600 hover:underline">
                Log in
              </Link>
            </>
          )}
        </p>
        <p className="mt-2 text-center text-sm text-muted">
          Want to sell tickets for your event?{" "}
          <Link href="/organizers/apply" className="font-semibold text-brand-600 hover:underline">
            Apply to be an organizer
          </Link>
        </p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
