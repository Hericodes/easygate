import { prisma } from "./db";
import { UserError } from "./api";
import type { SessionUser } from "./auth";
import { guestPagePath, invitePath } from "./guest-tokens";
import {
  checkCodeLock,
  codeEventBySlug,
  countWrongCode,
  inviteByToken,
  normalizeAccessCode,
  normalizeEmail,
  NotAvailableError,
  registrationState,
  STATE_MESSAGE,
  usableCode,
  WrongCodeError,
  type RegistrationState,
} from "./guests";
import { priceOrder } from "./promo";
import { expireStaleHolds, HOLD_MINUTES, newReference, takeSeats } from "./tickets";

/**
 * Paid places at private and code-only events. The code or invite decides who may pay; the place is held for
 * HOLD_MINUTES while they do. Once the payment is confirmed, fulfillOrder (lib/tickets.ts) creates the
 * registration, and only then do the guest page and meeting link exist. Refunding the order ends the guest's
 * access. Paying needs an account, so receipts and refunds belong to a real person.
 */

/** How the guest got in: an invite link's token, or a code-only event's slug and code. */
export type GuestEntry = { invite?: string | null; slug?: string | null; code?: string | null };

/** The ticket type a guest picked (or the cheapest). Null when the link or event isn't available. */
export async function guestTicketType(entry: GuestEntry, ticketTypeId?: string | null) {
  const invite = entry.invite ? await inviteByToken(entry.invite) : null;
  const event = invite?.event ?? (entry.slug ? await codeEventBySlug(entry.slug) : null);
  if (!event) return null;
  return (ticketTypeId ? event.ticketTypes.find((t) => t.id === ticketTypeId) : event.ticketTypes[0]) ?? null;
}

export type GuestPurchase =
  /** This person already has a place. */
  | { kind: "already"; guestPath: string }
  | {
      kind: "pay";
      order: { id: string; reference: string; quantity: number; amountKobo: number; discountKobo: number };
      event: { title: string };
      ticketType: { name: string };
    };

/** Checks the invite or code, then holds one place for the user to pay for. */
export async function startGuestPurchase(entry: GuestEntry & { ticketTypeId?: string | null; user: SessionUser; visitor: string }): Promise<GuestPurchase> {
  const { user } = entry;
  const email = normalizeEmail(user.email);
  const invite = entry.invite ? await inviteByToken(entry.invite) : null;
  const found = invite?.event ?? (entry.slug ? await codeEventBySlug(entry.slug) : null);
  if (!found) throw new NotAvailableError();
  const eventId = found.id;
  if (!invite) {
    if (!entry.code) throw new UserError("Enter your access code");
    await checkCodeLock(eventId, entry.visitor);
  }
  if (found.guestsNeedAccount && !user.emailVerifiedAt) {
    throw new UserError("This event needs a verified email. Open the link we emailed you when you signed up, then try again.", 401);
  }
  for (const t of found.ticketTypes) await expireStaleHolds(t.id);

  try {
    return await prisma.$transaction(async (tx) => {
      // Locks always go in this order (person, then invite or code, then the seat row), as in fulfillOrder.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reg:${eventId}:${email}`}))`;
      const existing = await tx.registration.findFirst({ where: { eventId, OR: [{ email }, { userId: user.id }] } });
      if (existing?.status === "CONFIRMED") {
        if (existing.userId === user.id || user.emailVerifiedAt) return { kind: "already", guestPath: guestPagePath(existing.id) } as const;
        throw new UserError("This email is already registered. Confirm your email address, then open My Tickets to see it.", 409);
      }
      if (existing) throw new UserError("Your place at this event was cancelled, so you can't register again. Ask the organizer if that's a mistake.", 409);

      let accessCodeId: string | null = null;
      if (invite) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invite:${invite.id}`}))`;
      } else {
        const known = await tx.accessCode.findUnique({
          where: { eventId_code: { eventId, code: normalizeAccessCode(entry.code ?? "") } },
          select: { id: true },
        });
        if (known) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`access-code:${known.id}`}))`;
      }

      // They came back without finishing: give up the earlier hold and start again. If that earlier payment
      // still lands as well, fulfillOrder refunds it.
      const unfinished = await tx.order.findMany({ where: { eventId, userId: user.id, status: "PENDING" } });
      for (const o of unfinished) {
        const ended = await tx.order.updateMany({ where: { id: o.id, status: "PENDING" }, data: { status: "EXPIRED" } });
        if (ended.count) await tx.ticketType.update({ where: { id: o.ticketTypeId }, data: { held: { decrement: o.quantity } } });
      }

      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, include: { ticketTypes: { orderBy: { priceKobo: "asc" } } } });
      const state = registrationState(event, event.ticketTypes);
      if (state !== "open") throw new UserError(STATE_MESSAGE[state], 409);
      const ticketType = entry.ticketTypeId ? event.ticketTypes.find((t) => t.id === entry.ticketTypeId) : event.ticketTypes[0];
      if (!ticketType) throw new UserError("Choose a ticket");
      if (ticketType.priceKobo <= 0) throw new UserError("This place is free now. Refresh the page and register.", 409);

      if (invite) {
        const now = await tx.eventInvite.findUniqueOrThrow({ where: { id: invite.id } });
        if (event.access !== "PRIVATE" || now.kind !== event.linkMode || now.status === "CANCELLED") throw new NotAvailableError();
        if (now.kind === "PERSONAL") {
          if (now.status === "USED") throw new UserError("This invite link has already been used to register.", 409);
          const paying = await tx.order.count({ where: { inviteId: now.id, status: "PENDING" } });
          if (paying) throw new UserError(`Someone is paying with this invite link right now. Try again in ${HOLD_MINUTES} minutes.`, 409);
        }
      } else {
        if (event.access !== "CODE") throw new NotAvailableError();
        accessCodeId = (await usableCode(tx, eventId, entry.code ?? "")).id;
      }

      if (!(await takeSeats(tx, ticketType.id, 1, "held"))) throw new UserError(STATE_MESSAGE.full, 409);
      const { amountKobo, feeKobo, discountKobo } = priceOrder(ticketType.priceKobo, 1);
      const order = await tx.order.create({
        data: {
          reference: newReference(),
          quantity: 1,
          amountKobo,
          feeKobo,
          discountKobo,
          status: "PENDING",
          expiresAt: new Date(Date.now() + HOLD_MINUTES * 60e3),
          userId: user.id,
          eventId,
          ticketTypeId: ticketType.id,
          inviteId: invite?.id ?? null,
          accessCodeId,
        },
      });
      return { kind: "pay", order, event, ticketType } as const;
    });
  } catch (err) {
    if (err instanceof WrongCodeError) await countWrongCode(eventId, entry.visitor);
    throw err;
  }
}

type PageEvent = Parameters<typeof registrationState>[0] & {
  ticketTypes: { id: string; name: string; priceKobo: number; quantity: number; sold: number; held: number }[];
};

/**
 * What the register form needs: whether registration is open, and each ticket with its places left. When an event
 * only looks full because of unfinished payments, holds that ran out are released first, and someone with their own
 * unfinished payment can start again (their place is still held for them).
 */
export async function guestRegistration(event: PageEvent, user: { id: string } | null) {
  let types = event.ticketTypes;
  let state: RegistrationState = registrationState(event, types);
  let mine: string | null = null;
  if (state === "full" && types.some((t) => t.held > 0)) {
    for (const t of types) await expireStaleHolds(t.id);
    types = await prisma.ticketType.findMany({ where: { eventId: event.id }, orderBy: { priceKobo: "asc" } });
    state = registrationState(event, types);
    if (state === "full" && user) {
      mine = (await prisma.order.findFirst({ where: { eventId: event.id, userId: user.id, status: "PENDING" }, select: { ticketTypeId: true } }))?.ticketTypeId ?? null;
      if (mine) state = "open";
    }
  }
  return {
    state,
    ticketTypes: types.map((t) => ({ id: t.id, name: t.name, priceKobo: t.priceKobo, left: t.quantity - t.sold - t.held + (t.id === mine ? 1 : 0) })),
  };
}

/** Where a buyer goes after paying: a guest to their guest page, a ticket buyer to My Tickets. */
export async function paidPath(reference: string) {
  const reg = await prisma.registration.findFirst({ where: { order: { reference }, status: "CONFIRMED" }, select: { id: true } });
  return reg ? guestPagePath(reg.id) : `/tickets?ref=${reference}`;
}

/** Where a buyer goes when the payment didn't go through: a guest back to where they register, to try again. */
export async function notPaidPath(reference: string) {
  const order = await prisma.order.findUnique({
    where: { reference },
    select: { inviteId: true, accessCode: { select: { code: true } }, event: { select: { slug: true } } },
  });
  if (order?.inviteId) return `${invitePath(order.inviteId)}?payment=failed`;
  if (order?.accessCode) return `/events/${order.event.slug}?code=${encodeURIComponent(order.accessCode.code)}&payment=failed#tickets`;
  return "/tickets?error=payment-failed";
}

/** The ?error= shown on My Tickets when money arrived but no place could be given (it's refunded automatically). */
export const refundedError = (reason: string) => (reason === "cancelled" ? "event-cancelled" : reason === "already-registered" ? "already-registered" : "sold-out");
