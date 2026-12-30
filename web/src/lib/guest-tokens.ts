import crypto from "crypto";

/**
 * Tokens in private links: invite links (/invite/<token>) and guests' own pages (/guest/<token>).
 *
 * A token is an HMAC of the row's id with the server secret, so the server can show an invite link again
 * (Copy) or resend a guest's link without storing the link anywhere. The database keeps only a SHA-256 hash
 * of the token, for looking it up: someone who reads the database can't rebuild any link without the secret.
 * Tokens are 256 bits. Changing AUTH_SECRET changes every link, so old links stop working.
 */

const secret = () => {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
    return "dev-secret";
  }
  return value;
};

export type GuestTokenKind = "invite" | "guest";

export const guestToken = (kind: GuestTokenKind, id: string) =>
  crypto.createHmac("sha256", secret()).update(`look4event:${kind}:${id}`).digest("base64url");

export const hashGuestToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export const tokenHashFor = (kind: GuestTokenKind, id: string) => hashGuestToken(guestToken(kind, id));

/** Only well-formed tokens reach the database. */
export const looksLikeGuestToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

/** A new row id, made here because the token hash is stored with the row. */
export const newRowId = () => "g" + crypto.randomBytes(15).toString("hex");

/** Site-relative links. */
export const invitePath = (inviteId: string) => `/invite/${guestToken("invite", inviteId)}`;
export const guestPagePath = (registrationId: string) => `/guest/${guestToken("guest", registrationId)}`;
