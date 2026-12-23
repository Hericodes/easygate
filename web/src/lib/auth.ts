import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { prisma } from "./db";
import { emailEnabled } from "./email";

const COOKIE = "eg_session";
const secret = () => {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    // Never sign or accept sessions with a guessable fallback on the live site.
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
    return new TextEncoder().encode("dev-secret");
  }
  return new TextEncoder().encode(value);
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  campus: string | null;
  avatarUrl: string | null;
  emailVerifiedAt: Date | null;
  organizerVerifiedAt: Date | null;
};

/** A login token. `sv` is the account's sessionVersion: raising it signs out every device. */
export async function createToken(userId: string, sessionVersion = 0) {
  return new SignJWT({ sub: userId, sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret());
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

/** Signs this browser in: creates a token for the account's current session version and sets the cookie. */
export async function startSession(user: { id: string; sessionVersion: number }) {
  const token = await createToken(user.id, user.sessionVersion);
  await setSessionCookie(token);
  return token;
}

export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

/** Reads the session from the cookie (web) or an Authorization: Bearer header (mobile). */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const auth = (await headers()).get("authorization");
  const token = auth?.startsWith("Bearer ")
    ? auth.slice(7)
    : (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub) return null;
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        campus: true,
        avatarUrl: true,
        emailVerifiedAt: true,
        organizerVerifiedAt: true,
        sessionVersion: true,
      },
    });
    // Tokens from before a password reset (older version) no longer work. Tokens made before
    // versions existed have no `sv` and count as version 0.
    if (!user || user.sessionVersion !== (Number(payload.sv) || 0)) return null;
    const { sessionVersion: _sv, ...session } = user;
    return session;
  } catch {
    return null;
  }
}

/**
 * True when the account still has to confirm its email before free tickets and transfers.
 * Only enforced once email sending is set up, otherwise nobody could ever confirm.
 */
export function needsEmailVerification(user: { emailVerifiedAt: Date | null }) {
  return emailEnabled() && !user.emailVerifiedAt;
}

/**
 * Roles: STUDENT < ORGANIZER < ADMIN < SUPER_ADMIN.
 * Anyone with a confirmed email can become an organizer (open hosting). Admins review events and verify
 * organizers; only the super admin can make or remove admins.
 */
export const ROLE_LABEL: Record<string, string> = {
  STUDENT: "Student",
  ORGANIZER: "Organizer",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super admin",
};

export function isSuperAdmin(user: { role: string } | null) {
  return user?.role === "SUPER_ADMIN";
}

export function isAdmin(user: { role: string } | null) {
  return user?.role === "ADMIN" || isSuperAdmin(user);
}

export function isOrganizer(user: { role: string } | null) {
  return user?.role === "ORGANIZER" || isAdmin(user);
}

/** An organizer an admin has checked: shows the "Verified organizer" badge and can be paid out. */
export function isVerifiedOrganizer(user: { role: string; organizerVerifiedAt: Date | null } | null) {
  return Boolean(user && isOrganizer(user) && (user.organizerVerifiedAt || isAdmin(user)));
}

/** Whose new events go live without waiting for an admin: admins and verified organizers. Everyone else's are reviewed. */
export function publishesWithoutReview(user: { role: string; organizerVerifiedAt: Date | null } | null) {
  return isVerifiedOrganizer(user);
}
