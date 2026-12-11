import crypto from "crypto";
import { prisma } from "./db";

export type CheckinResult = "VALID" | "ALREADY_USED" | "WRONG_EVENT" | "NOT_FOUND" | "VOID";

/** Normalises what a scanner read or someone typed: trims, upper-cases. */
export const normaliseCode = (code: string) => code.trim().toUpperCase();

/** How the offline guest list stores a code: SHA-256, so the downloaded list can't be turned into tickets. */
export const hashCode = (code: string) => crypto.createHash("sha256").update(normaliseCode(code)).digest("hex");

/**
 * Checks a ticket in for an event. `at` is when it was scanned (offline scans arrive later).
 * Safe with several doors scanning at once: the conditional update lets only the first one through.
 */
export async function checkInTicket(eventId: string, rawCode: string, at = new Date()) {
  const code = normaliseCode(rawCode);
  const ticket = await prisma.ticket.findUnique({
    where: { code },
    include: { user: { select: { name: true } }, ticketType: { select: { name: true } } },
  });
  if (!ticket) {
    // A ticket that was sent to a friend gets a new code; say so instead of "invalid".
    const moved = await prisma.ticketTransfer.findFirst({ where: { oldCode: code }, select: { id: true } });
    return { result: (moved ? "VOID" : "NOT_FOUND") as CheckinResult, code, reason: moved ? "This ticket was sent to someone else" : undefined };
  }
  const info = { code, holder: ticket.user.name, ticketType: ticket.ticketType.name };
  if (ticket.eventId !== eventId) return { result: "WRONG_EVENT" as CheckinResult, ...info };
  if (ticket.voidedAt) return { result: "VOID" as CheckinResult, ...info, reason: "This ticket was refunded or cancelled" };

  const updated = await prisma.ticket.updateMany({
    where: { id: ticket.id, checkedInAt: null, voidedAt: null },
    data: { checkedInAt: at },
  });
  if (updated.count === 0) {
    const fresh = await prisma.ticket.findUnique({ where: { id: ticket.id }, select: { checkedInAt: true, voidedAt: true } });
    if (fresh?.voidedAt) return { result: "VOID" as CheckinResult, ...info, reason: "This ticket was refunded or cancelled" };
    return { result: "ALREADY_USED" as CheckinResult, checkedInAt: fresh?.checkedInAt ?? null, ...info };
  }
  return { result: "VALID" as CheckinResult, ...info };
}

/** Everything a door needs to keep scanning without internet. Codes are hashed. */
export async function guestList(eventId: string) {
  const tickets = await prisma.ticket.findMany({
    where: { eventId },
    select: {
      code: true,
      checkedInAt: true,
      voidedAt: true,
      user: { select: { name: true } },
      ticketType: { select: { name: true } },
    },
  });
  const transfers = await prisma.ticketTransfer.findMany({ where: { ticket: { eventId } }, select: { oldCode: true } });
  return {
    eventId,
    generatedAt: new Date().toISOString(),
    tickets: tickets.map((t) => ({
      h: hashCode(t.code),
      holder: t.user.name,
      type: t.ticketType.name,
      checkedInAt: t.checkedInAt?.toISOString() ?? null,
      void: Boolean(t.voidedAt),
    })),
    // Old codes of tickets sent to friends, so offline doors can say "sent to someone else".
    moved: transfers.map((t) => hashCode(t.oldCode)),
  };
}
