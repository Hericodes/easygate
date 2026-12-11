import crypto from "crypto";
import { prisma } from "./db";

export type TokenKind = "VERIFY_EMAIL" | "RESET_PASSWORD";

const LIFETIME_MS: Record<TokenKind, number> = {
  VERIFY_EMAIL: 3 * 24 * 3600e3, // 3 days
  RESET_PASSWORD: 60 * 60e3, // 1 hour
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
