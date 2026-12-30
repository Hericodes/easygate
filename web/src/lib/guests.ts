import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { hit, RateLimitError } from "./rate-limit";
import { dateParts, hasEnded } from "./format";
import { layout, sendEmail } from "./email";
import { guestPagePath, hashGuestToken, invitePath, looksLikeGuestToken, newRowId, tokenHashFor } from "./guest-tokens";

/**
 * Guests of private and code-only events. These events are always online; guests register with name and email
 * (no account) and get a private guest page with the meeting link. Rules:
 *  - PRIVATE events are only reachable through an invite link; anything wrong with the link shows the same
 *    "This event is not available" page, revealing nothing.
 *  - Opening a link never uses it up (email and chat apps open links to build previews); registering does.
 *  - One registration per email per event. Registering again only re-sends the guest link ("Check your email").
 *  - The link or code, the guest limit and duplicates are checked in one transaction.
 */

export const ACCESS_TYPES = ["PUBLIC", "CODE", "PRIVATE"] as const;
export type Access = (typeof ACCESS_TYPES)[number];
export const LINK_MODES = ["PERSONAL", "SHARED"] as const;
export type LinkMode = (typeof LINK_MODES)[number];

/** Private and code-only events are online; their venue is always this. */
export const ONLINE_VENUE = "Online";

export const isGuestEvent = (event: { access: string }) => event.access !== "PUBLIC";

const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};
/** Wrong access codes a visitor may try per event before waiting. Set ACCESS_CODE_MAX_TRIES to change. */
export const codeMaxTries = () => envInt("ACCESS_CODE_MAX_TRIES", 5);
/** How long, in minutes, after too many wrong codes. Set ACCESS_CODE_WAIT_MINUTES to change. */
export const codeWaitMinutes = () => envInt("ACCESS_CODE_WAIT_MINUTES", 15);

export const ACCESS_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;
/** Codes aren't case-sensitive and spaces around them don't count. */
export const normalizeAccessCode = (raw: string) => raw.trim().toUpperCase();
export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

/** The message every bad link or removed guest gets. */
export class NotAvailableError extends UserError {
  constructor() {
    super("This event is not available", 404);
  }
}

type EventForGuests = {
  id: string;
  access: string;
  status: string;
  published: boolean;
  cancelledAt: Date | null;
  startsAt: Date;
  endsAt: Date | null;
  registrationClosesAt: Date | null;
};

/** Live for guests: approved and published. Cancelled and ended events still show their state to people with a link. */
const visibleToGuests = (e: EventForGuests) => e.published && e.status === "APPROVED" && e.access !== "PUBLIC";

export type RegistrationState = "open" | "closed" | "full" | "cancelled" | "ended";

/** Whether new guests can register now. */
export function registrationState(e: EventForGuests, ticketTypes: readonly { quantity: number; sold: number; held: number }[]): RegistrationState {
  if (e.cancelledAt) return "cancelled";
  if (hasEnded(e)) return "ended";
  if (e.registrationClosesAt && e.registrationClosesAt <= new Date()) return "closed";
  if (ticketTypes.every((t) => t.sold + t.held >= t.quantity)) return "full";
  return "open";
}

const STATE_MESSAGE: Record<Exclude<RegistrationState, "open">, string> = {
  cancelled: "This event has been cancelled.",
  ended: "This event has ended.",
  closed: "Registration has closed.",
  full: "Registration is full.",
};

const guestEventInclude = {
  ticketTypes: { orderBy: { priceKobo: "asc" } },
  organizer: { select: { id: true, name: true, avatarUrl: true } },
} satisfies Prisma.EventInclude;

/** The invite behind a link, with its event; null for any link that shouldn't open (wrong, cancelled, switched off). */
export async function inviteByToken(token: string) {
  if (!looksLikeGuestToken(token)) return null;
  const invite = await prisma.eventInvite.findUnique({
    where: { tokenHash: hashGuestToken(token) },
    include: { event: { include: guestEventInclude } },
  });
  if (!invite || invite.status === "CANCELLED") return null;
  const e = invite.event;
  if (e.access !== "PRIVATE" || !visibleToGuests(e) || invite.kind !== e.linkMode) return null;
  return invite;
}

/** A guest's registration from their guest-page link; null once removed or for a wrong link. */
export async function registrationByToken(token: string) {
  if (!looksLikeGuestToken(token)) return null;
  const reg = await prisma.registration.findUnique({
    where: { tokenHash: hashGuestToken(token) },
    include: { event: { include: { ...guestEventInclude, guestInfo: true } }, ticketType: { select: { name: true } } },
  });
  if (!reg || reg.status !== "CONFIRMED" || !visibleToGuests(reg.event)) return null;
  return reg;
}

/** A code-only event by its slug, for its public page and registration. */
export async function codeEventBySlug(slug: string) {
  const event = await prisma.event.findUnique({ where: { slug }, include: guestEventInclude });
  if (!event || event.access !== "CODE" || !visibleToGuests(event)) return null;
  return event;
}

// ---------- Access codes ----------

const codeTriesKey = (eventId: string, visitor: string) => `code:${eventId}:${visitor}`;

/** Throws while the visitor has to wait after too many wrong codes. */
async function checkCodeLock(eventId: string, visitor: string) {
  const row = await prisma.rateLimit.findUnique({ where: { key: codeTriesKey(eventId, visitor) } });
  if (row && row.resetAt > new Date() && row.count >= codeMaxTries()) {
    const secs = Math.ceil((row.resetAt.getTime() - Date.now()) / 1000);
    throw new RateLimitError(secs, `Too many wrong codes. Try again in ${Math.max(1, Math.ceil(secs / 60))} minutes.`);
  }
}

const countWrongCode = (eventId: string, visitor: string) => hit(codeTriesKey(eventId, visitor), codeMaxTries(), codeWaitMinutes() * 60);

/** Checks a code against the event, in or out of a transaction. Throws the message the guest sees. */
async function usableCode(db: Prisma.TransactionClient | typeof prisma, eventId: string, raw: string) {
  const code = normalizeAccessCode(raw);
  const row = ACCESS_CODE_PATTERN.test(code) ? await db.accessCode.findUnique({ where: { eventId_code: { eventId, code } } }) : null;
  if (!row) throw new WrongCodeError("That code isn't right. Check it and try again.");
  if (!row.active) throw new WrongCodeError("This code isn't working right now. Ask the organizer for a new one.");
  if (row.endsAt && row.endsAt <= new Date()) throw new WrongCodeError("This code has expired. Ask the organizer for a new one.");
  if (row.maxUses !== null) {
    const used = await db.registration.count({ where: { accessCodeId: row.id, status: "CONFIRMED" } });
    if (used >= row.maxUses) throw new WrongCodeError("This code has been used up. Ask the organizer for a new one.");
  }
  return row;
}

class WrongCodeError extends UserError {
  constructor(message: string) {
    super(message, 400);
  }
}

/**
 * The "Enter your code" step. A wrong code counts towards the visitor's limit; checking a code never uses it.
 * `visitor` is the caller's IP address.
 */
export async function checkAccessCode(eventId: string, raw: string, visitor: string) {
  await checkCodeLock(eventId, visitor);
  try {
    return await usableCode(prisma, eventId, raw);
  } catch (err) {
    if (err instanceof WrongCodeError) await countWrongCode(eventId, visitor);
    throw err;
  }
}

// ---------- Registering ----------

export type RegisterInput = {
  name: string;
  email: string;
  phone?: string | null;
  ticketTypeId?: string | null;
  code?: string | null;
  /** The caller's IP address, for the wrong-code limit. */
  visitor: string;
};

/**
 * `already` means the email is registered for this event: the caller says "Check your email" and re-sends the
 * guest link (it's never shown on screen). Bad links throw NotAvailableError.
 */
export type RegisterResult =
  | { kind: "registered"; registrationId: string; guestPath: string }
  /** `registrationId`: the guest's registration, to re-send their link; null if they were removed (nothing is sent). */
  | { kind: "already"; registrationId: string | null };

/** Registration through an invite link (private events). */
export async function registerWithInvite(token: string, input: RegisterInput): Promise<RegisterResult> {
  const invite = await inviteByToken(token);
  if (!invite) throw new NotAvailableError();
  return registerFor(invite.eventId, { ...input, email: normalizeEmail(input.email), inviteId: invite.id });
}

/** Registration for a code-only event, by slug. */
export async function registerWithCode(slug: string, input: RegisterInput): Promise<RegisterResult> {
  const event = await codeEventBySlug(slug);
  if (!event) throw new NotAvailableError();
  if (!input.code) throw new UserError("Enter your access code");
  await checkCodeLock(event.id, input.visitor);
  return registerFor(event.id, { ...input, email: normalizeEmail(input.email), inviteId: null });
}

async function registerFor(eventId: string, input: RegisterInput & { inviteId: string | null }): Promise<RegisterResult> {
  const { email } = input;
  let result: RegisterResult;
  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reg:${eventId}:${email}`}))`;
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, include: { ticketTypes: true } });
      if (!visibleToGuests(event)) throw new NotAvailableError();

      const existing = await tx.registration.findUnique({ where: { eventId_email: { eventId, email } }, select: { id: true, status: true } });
      if (existing) return { kind: "already", registrationId: existing.status === "CONFIRMED" ? existing.id : null } as const;

      const state = registrationState(event, event.ticketTypes);
      if (state !== "open") throw new UserError(STATE_MESSAGE[state], 409);

      const ticketType = input.ticketTypeId
        ? event.ticketTypes.find((t) => t.id === input.ticketTypeId)
        : [...event.ticketTypes].sort((a, b) => a.priceKobo - b.priceKobo)[0];
      if (!ticketType) throw new UserError("Choose a ticket");
      if (ticketType.priceKobo > 0) throw new UserError("Paid registration isn't available yet");

      let accessCodeId: string | null = null;
      if (input.inviteId) {
        const invite = await tx.eventInvite.findUniqueOrThrow({ where: { id: input.inviteId } });
        if (invite.kind !== event.linkMode || invite.status === "CANCELLED") throw new NotAvailableError();
        if (invite.kind === "PERSONAL") {
          // One registration per personal link, even if it's opened twice at the same moment.
          const used = await tx.eventInvite.updateMany({ where: { id: invite.id, status: "ACTIVE" }, data: { status: "USED", usedAt: new Date() } });
          if (used.count === 0) throw new UserError("This invite link has already been used to register. Check your email for your guest link.", 409);
        }
      } else {
        if (event.access !== "CODE") throw new NotAvailableError();
        const known = await tx.accessCode.findUnique({ where: { eventId_code: { eventId, code: normalizeAccessCode(input.code ?? "") } }, select: { id: true } });
        // Codes with a use limit: one registration at a time per code, so two people can't take its last use.
        if (known) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`access-code:${known.id}`}))`;
        accessCodeId = (await usableCode(tx, eventId, input.code ?? "")).id;
      }

      const seat = await tx.$executeRaw`
        UPDATE "TicketType" SET "sold" = "sold" + 1
        WHERE "id" = ${ticketType.id} AND "eventId" = ${eventId} AND "sold" + "held" + 1 <= "quantity"`;
      if (seat === 0) throw new UserError(event.ticketTypes.length > 1 ? `${ticketType.name} is full.` : "Registration is full.", 409);

      const id = newRowId();
      await tx.registration.create({
        data: {
          id,
          tokenHash: tokenHashFor("guest", id),
          name: input.name.trim(),
          email,
          phone: input.phone?.trim() || null,
          eventId,
          ticketTypeId: ticketType.id,
          inviteId: input.inviteId,
          accessCodeId,
        },
      });
      return { kind: "registered", registrationId: id, guestPath: guestPagePath(id) } as const;
    });
  } catch (err) {
    if (err instanceof WrongCodeError) await countWrongCode(eventId, input.visitor);
    // Two requests with the same email at once: the database's one-per-email rule caught the second.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.registration.findUnique({ where: { eventId_email: { eventId, email } }, select: { id: true, status: true } });
      return { kind: "already", registrationId: existing?.status === "CONFIRMED" ? existing.id : null };
    }
    throw err;
  }
  return result;
}

// ---------- Emails ----------

const when = (d: Date) => {
  const p = dateParts(d);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.time}`;
};

/** "You're registered", with the button to the guest page. The meeting link itself is never emailed. */
export async function sendGuestConfirmation(registrationId: string) {
  const reg = await prisma.registration.findUnique({
    where: { id: registrationId },
    include: { event: { select: { title: true, startsAt: true, organizer: { select: { name: true } } } } },
  });
  if (!reg || reg.status !== "CONFIRMED") return false;
  const { html, text } = layout({
    heading: `You're registered for ${reg.event.title}`,
    paragraphs: [
      `Hi ${reg.name.split(" ")[0]}, your place is confirmed.`,
      "Your guest page has the meeting link and everything the organizer shares. Keep this email: the button only works for you.",
    ],
    details: [
      ["When", when(reg.event.startsAt)],
      ["Where", ONLINE_VENUE],
      ["Organizer", reg.event.organizer.name],
    ],
    button: { label: "Open my guest page", href: guestPagePath(reg.id) },
    footer: `You're getting this because you registered for ${reg.event.title} on Look4Event. Lost this email? Go to look4event.com/guest to get your link again.`,
  });
  return sendEmail({ to: reg.email, subject: `You're registered: ${reg.event.title}`, html, text });
}

/** A personal invite, sent by the organizer. */
export async function sendInviteEmail(inviteId: string) {
  const invite = await prisma.eventInvite.findUnique({
    where: { id: inviteId },
    include: { event: { select: { title: true, startsAt: true, organizer: { select: { name: true } } } } },
  });
  if (!invite?.email || invite.status !== "ACTIVE") return false;
  const { html, text } = layout({
    heading: `You're invited to ${invite.event.title}`,
    paragraphs: [
      `${invite.event.organizer.name} invited you to ${invite.event.title}, an online event on Look4Event.`,
      "This link is just for you and lets one person register. Please don't forward it.",
    ],
    details: [["When", when(invite.event.startsAt)]],
    button: { label: "See the invite", href: invitePath(invite.id) },
    footer: `${invite.event.organizer.name} added your email to their guest list on Look4Event. Not expecting this? You can ignore it.`,
  });
  const sent = await sendEmail({ to: invite.email, subject: `Invitation: ${invite.event.title}`, html, text });
  if (sent) await prisma.eventInvite.update({ where: { id: invite.id }, data: { sentAt: new Date() } });
  return sent;
}

/**
 * "Lost your link?": emails the guest links of every event this address is registered for that hasn't ended.
 * Says nothing about whether any exist.
 */
export async function sendGuestLinks(rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  const regs = await prisma.registration.findMany({
    where: { email, status: "CONFIRMED", event: { status: "APPROVED", published: true, cancelledAt: null, access: { not: "PUBLIC" } } },
    include: { event: { select: { title: true, startsAt: true, endsAt: true } } },
    orderBy: { event: { startsAt: "asc" } },
    take: 20,
  });
  const upcoming = regs.filter((r) => !hasEnded(r.event)).slice(0, 10);
  for (const r of upcoming) await sendGuestConfirmation(r.id);
  return upcoming.length;
}
