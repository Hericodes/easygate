import { NextResponse } from "next/server";
import { OAUTH_COOKIE, appReturnUrl, authorizationUrl, googleEnabled, isChallenge, newOAuthAttempt } from "@/lib/google";

/**
 * Starts "Continue with Google". ?next=/path is where to land afterwards. The phone app opens this with
 * ?app=<challenge> instead, and gets a one-time code back (see lib/auth-tokens.ts).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const app = url.searchParams.get("app");
  if (app !== null && !isChallenge(app)) return NextResponse.redirect(appReturnUrl({ error: "google-failed" }));
  if (!googleEnabled()) {
    if (app) return NextResponse.redirect(appReturnUrl({ error: "google-not-configured" }));
    return NextResponse.redirect(new URL("/login?error=google-not-configured", url.origin));
  }
  const rawNext = url.searchParams.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const { state, verifier, challenge } = newOAuthAttempt();
  const res = NextResponse.redirect(authorizationUrl(url.origin, state, challenge));
  res.cookies.set(OAUTH_COOKIE, JSON.stringify({ state, verifier, next, ...(app ? { app } : {}) }), {
    httpOnly: true,
    sameSite: "lax", // must survive the top-level redirect back from Google
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 600,
  });
  return res;
}
