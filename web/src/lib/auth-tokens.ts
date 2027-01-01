import crypto from "crypto";
import { prisma } from "./db";

export type TokenKind = "VERIFY_EMAIL" | "RESET_PASSWORD" | "APP_LOGIN";

const LIFETIME_MS: Record<TokenKind, number> = {
  VERIFY_EMAIL: 3 * 24 * 3600e3, // 3 days
  RESET_PASSWORD: 60 * 60e3, // 1 hour
  APP_LOGIN: 2 * 60e3, // 2 minutes: only the jump from the browser back to the phone app
};

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/**
 * Makes a one-time link token for an account and returns it (only its hash is stored).
 * Earlier unused tokens of the same kind stop working, so only the newest email's link works.
 */
export async function issueToken(user: { id: string; email: string }, kind: TokenKind) {
  const token = crypto.randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId: user.id, kind, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({
      data: {
        userId: user.id,
        kind,
        email: user.email,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + LIFETIME_MS[kind]),
      },
    }),
  ]);
  return token;
}

/**
 * Checks a token without using it up (to show the reset form only for a working link).
 * Returns the account, or null if the link is wrong, used, expired, or for an email the account no longer has.
 */
export async function peekToken(token: string, kind: TokenKind) {
  const row = await prisma.authToken.findUnique({
    where: { tokenHash: hash(token) },
    include: { user: { select: { id: true, email: true, sessionVersion: true } } },
  });
  if (!row || row.kind !== kind || row.usedAt || row.expiresAt < new Date()) return null;
  if (row.user.email !== row.email) return null;
  return row;
}

/** Uses up a token, exactly once even if the link is opened twice at the same moment. */
export async function consumeToken(token: string, kind: TokenKind) {
  const row = await peekToken(token, kind);
  if (!row) return null;
  const used = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1 ? row : null;
}

/** PKCE: what the app sends first (`challenge`) is the hash of a secret it keeps until the end (`verifier`). */
const challengeOf = (verifier: string) => crypto.createHash("sha256").update(verifier).digest("base64url");
const appLoginHash = (code: string, challenge: string) => hash(`${code}.${challenge}`);

/**
 * A one-time code for the phone app after "Continue with Google". It travels back in a look4event:// link, which
 * another app on the phone could catch, so it's tied to the app's `challenge` and is useless without the secret.
 */
export async function issueAppLogin(user: { id: string; email: string }, challenge: string) {
  const code = crypto.randomBytes(32).toString("base64url");
  await prisma.authToken.create({
    data: {
      userId: user.id,
      kind: "APP_LOGIN",
      email: user.email,
      tokenHash: appLoginHash(code, challenge),
      expiresAt: new Date(Date.now() + LIFETIME_MS.APP_LOGIN),
    },
  });
  return code;
}

/** The account behind an app login code, once; null if the code is wrong, used, expired or from another phone. */
export async function redeemAppLogin(code: string, verifier: string) {
  const row = await prisma.authToken.findUnique({
    where: { tokenHash: appLoginHash(code, challengeOf(verifier)) },
    include: { user: { select: { id: true, sessionVersion: true } } },
  });
  if (!row || row.kind !== "APP_LOGIN" || row.usedAt || row.expiresAt < new Date()) return null;
  const used = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1 ? row.user : null;
}
