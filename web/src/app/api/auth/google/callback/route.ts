import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { issueAppLogin } from "@/lib/auth-tokens";
import { OAUTH_COOKIE, appReturnUrl, exchangeCode, googleEnabled } from "@/lib/google";
import { DEFAULT_CAMPUS } from "@/lib/campus";

/** Google redirects here with ?code&state after the user picks an account. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });
  // `app`: started from the phone app, so the answer goes back there and this browser isn't signed in.
  let saved: { state: string; verifier: string; next: string; app?: string } | null = null;
  try {
    saved = JSON.parse(raw ?? "");
  } catch {}
  const fail = (error: string) =>
    NextResponse.redirect(saved?.app ? appReturnUrl({ error }) : new URL(`/login?error=${error}`, url.origin));

  if (!googleEnabled()) return fail("google-not-configured");
  if (url.searchParams.get("error")) return fail("google-cancelled"); // user pressed Cancel
  if (!saved) return fail("google-expired");
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== saved.state) return fail("google-expired");

  try {
    const profile = await exchangeCode(url.origin, code, saved.verifier);

    // 1) returning Google user, 2) existing email account → link Google, 3) brand-new student
    let user = await prisma.user.findUnique({ where: { googleId: profile.sub } });
    if (!user) {
      const byEmail = await prisma.user.findUnique({ where: { email: profile.email } });
      // Google has confirmed the address, so the account's email counts as confirmed.
      user = byEmail
        ? await prisma.user.update({
            where: { id: byEmail.id },
            data: {
              googleId: profile.sub,
              emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
              // A password set on an address nobody ever confirmed may belong to someone else:
              // drop it and sign out other devices. The owner can set a new one on their profile.
              ...(!byEmail.emailVerifiedAt && byEmail.passwordHash
                ? { passwordHash: null, sessionVersion: { increment: 1 } }
                : {}),
            },
          })
        : await prisma.user.create({
            data: {
              name: profile.name,
              email: profile.email,
              emailVerifiedAt: new Date(),
              googleId: profile.sub,
              campus: DEFAULT_CAMPUS,
              role: "STUDENT",
            },
          });
    }

    if (saved.app) return NextResponse.redirect(appReturnUrl({ code: await issueAppLogin(user, saved.app) }));
    await startSession(user);
    return NextResponse.redirect(new URL(saved.next || "/", url.origin));
  } catch (err) {
    console.error("Google sign-in failed", err);
    return fail("google-failed");
  }
}
