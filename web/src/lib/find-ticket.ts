import { createHash, randomInt, timingSafeEqual } from "crypto";
import QRCode from "qrcode";
import { prisma } from "./db";
import { UserError } from "./api";
import { layout, sendEmail } from "./email";
import { guestPagePath } from "./guest-tokens";
import { normalizeEmail } from "./guests";

/**
 * "Find my ticket" on an event page. Logged in: what you have for the event, straight away. Not logged in:
 * type your email, get a 6-digit code by email, type it, and your tickets (QR codes) or guest page appear.
 * The code proves the email is yours, so typing someone else's email never shows their tickets. Whether an
 * email has anything for the event is never revealed on screen either.
 */

export const LOOKUP_MINUTES = 10;
export const LOOKUP_MAX_TRIES = 5;

export type FoundTicket = { code: string; typeName: string; status: "valid" | "used" | "refunded"; qr?: string };
export type FoundItems = {
  tickets: FoundTicket[];
  /** A private or code-only event's registration: the guest page. */
  guestPath: string | null;
};

const status = (t: { checkedInAt: Date | null; voidedAt: Date | null }): FoundTicket["status"] =>
  t.voidedAt ? "refunded" : t.checkedInAt ? "used" : "valid";

/**
 * What this person has for the event: tickets held by the account with this email (or `userId`), and a
 * confirmed registration with this email (or linked to `userId`). `withQr` adds QR codes for valid tickets.
 */
async function holdings(eventId: string, who: { email?: string | null; userId?: string | null }, withQr: boolean): Promise<FoundItems> {
  const email = who.email ? normalizeEmail(who.email) : null;
  const ticketOwners = [
    ...(who.userId ? [{ userId: who.userId }] : []),
    ...(email ? [{ user: { email: { equals: email, mode: "insensitive" as const } } }] : []),
  ];
  const regOwners = [...(who.userId ? [{ userId: who.userId }] : []), ...(email ? [{ email }] : [])];
  if (!ticketOwners.length) return { tickets: [], guestPath: null };
  const [tickets, reg] = await Promise.all([
    prisma.ticket.findMany({
      where: { eventId, OR: ticketOwners },
      select: { code: true, checkedInAt: true, voidedAt: true, ticketType: { select: { name: true } } },
      orderBy: { code: "asc" },
      take: 20,
    }),
    prisma.registration.findFirst({ where: { eventId, status: "CONFIRMED", OR: regOwners }, select: { id: true } }),
  ]);
  return {
    tickets: await Promise.all(
      tickets.map(async (t) => {
        const s = status(t);
        return {
          code: t.code,
          typeName: t.ticketType.name,
          status: s,
          ...(withQr && s === "valid" ? { qr: await QRCode.toDataURL(t.code, { margin: 1, width: 240 }) } : {}),
        };
      }),
    ),
    guestPath: reg ? guestPagePath(reg.id) : null,
  };
}

/**
 * For a logged-in user: their tickets and registration for this event. Matching by email only counts once
 * the account's email is verified (anyone can sign up with any address).
 */
export function findForAccount(eventId: string, user: { id: string; email: string; emailVerifiedAt: Date | null }) {
  return holdings(eventId, { userId: user.id, email: user.emailVerifiedAt ? user.email : null }, false);
}

const hashCode = (lookupId: string, code: string) => createHash("sha256").update(`${lookupId}:${code}`).digest("hex");

/**
 * Always sends one email: a 6-digit code if this email has tickets or a registration for the event, or a
 * "we couldn't find a ticket with this email" note if not. The screen looks the same either way, so only the
 * owner of the inbox learns the answer. Returns false if the email couldn't be sent.
 */
export async function sendLookupCode(event: { id: string; title: string; slug?: string }, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  const found = await holdings(event.id, { email }, false);
  const footer = "Someone (hopefully you) asked to find their ticket on Look4Event. Didn't ask? You can ignore this email.";
  if (!found.tickets.length && !found.guestPath) {
    const { html, text } = layout({
      heading: "We couldn't find a ticket",
      paragraphs: [
        `You asked to find your ticket for ${event.title}, but there's no ticket or registration for this event with ${email}.`,
        "If you got it with another email address, try that one on the event page. If you have a Look4Event account, log in and open My Tickets.",
      ],
      ...(event.slug ? { button: { label: "Back to the event", href: `/events/${event.slug}#find-my-ticket` } } : {}),
      footer,
    });
    return sendEmail({ to: email, subject: `No ticket found: ${event.title}`, html, text });
  }
  // A new code replaces any earlier one.
  await prisma.ticketLookup.updateMany({ where: { eventId: event.id, email, usedAt: null }, data: { usedAt: new Date() } });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await prisma.ticketLookup.create({
    data: { eventId: event.id, email, codeHash: "pending", expiresAt: new Date(Date.now() + LOOKUP_MINUTES * 60e3) },
    select: { id: true },
  });
  await prisma.ticketLookup.update({ where: { id: row.id }, data: { codeHash: hashCode(row.id, code) } });
  const { html, text } = layout({
    heading: `Your code: ${code}`,
    paragraphs: [
      `Type this code on the page for ${event.title} to see your ${found.tickets.length ? "tickets" : "guest page"}.`,
      `It works once, for the next ${LOOKUP_MINUTES} minutes. Don't share it with anyone.`,
    ],
    footer,
  });
  return sendEmail({ to: email, subject: `${code} is your Look4Event code`, html, text });
}

const WRONG = "That code isn't right, or it has expired. Check the latest email from us, or ask for a new code.";

/** Checks the code; if it's right, returns what this email has for the event (with QR codes). */
export async function verifyLookupCode(event: { id: string }, rawEmail: string, rawCode: string): Promise<FoundItems> {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  const row = await prisma.ticketLookup.findFirst({
    where: { eventId: event.id, email, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row || code.length !== 6) throw new UserError(WRONG, 400);
  const want = Buffer.from(row.codeHash);
  const got = Buffer.from(hashCode(row.id, code));
  if (want.length !== got.length || !timingSafeEqual(want, got)) {
    const tries = row.tries + 1;
    await prisma.ticketLookup.update({ where: { id: row.id }, data: { tries, ...(tries >= LOOKUP_MAX_TRIES ? { usedAt: new Date() } : {}) } });
    throw new UserError(tries >= LOOKUP_MAX_TRIES ? "Too many wrong codes. Ask for a new code." : WRONG, 400);
  }
  // Used once only, even if two requests arrive together.
  const used = await prisma.ticketLookup.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count === 0) throw new UserError(WRONG, 400);
  return holdings(event.id, { email }, true);
}
