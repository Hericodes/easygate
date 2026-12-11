import { prisma } from "./db";
import { UserError } from "./api";
import { needsEmailVerification, type SessionUser } from "./auth";
import { hasEnded } from "./format";
import { newTicketCode } from "./tickets";
import { audit } from "./audit";
import { later } from "./later";
import { sendTicketTransferred } from "./notify";
import { enforce } from "./rate-limit";

/**
 * Sends one of your tickets to someone else's Look4Event account. The ticket gets a new code,
 * so a screenshot of the old QR stops working at the gate.
 */
export async function transferTicket(user: SessionUser, code: string, toEmail: string) {
  if (needsEmailVerification(user)) {
    throw new UserError("Confirm your email address first. We sent you a link; you can resend it from your profile.", 403);
  }
  await enforce(`transfer:${user.id}`, 10, 3600, "You've sent a lot of tickets in the last hour. Try again later.");

  const ticket = await prisma.ticket.findUnique({
    where: { code },
    include: { event: { select: { id: true, title: true, startsAt: true, endsAt: true, cancelledAt: true, maxPerUser: true } } },
  });
  if (!ticket || ticket.userId !== user.id) throw new UserError("Ticket not found", 404);
  if (ticket.voidedAt) throw new UserError("This ticket was refunded or cancelled");
  if (ticket.checkedInAt) throw new UserError("This ticket has already been used at the gate");
  if (ticket.event.cancelledAt) throw new UserError("This event was cancelled");
  if (hasEnded(ticket.event)) throw new UserError("This event has ended");

  const to = await prisma.user.findUnique({ where: { email: toEmail.trim().toLowerCase() }, select: { id: true, name: true } });
  if (!to) throw new UserError("No Look4Event account uses that email. Ask your friend to sign up first (it's free), then send it.", 404);
  if (to.id === user.id) throw new UserError("That's your own account");

  const theirs = await prisma.ticket.count({ where: { userId: to.id, eventId: ticket.eventId, voidedAt: null } });
  if (theirs >= ticket.event.maxPerUser) {
    throw new UserError(`${to.name} already has the most tickets one person can hold for this event (${ticket.event.maxPerUser}).`);
  }

  const newCode = newTicketCode();
  const transfer = await prisma.$transaction(async (tx) => {
    // Conditional: a ticket scanned or sent at the same moment can't also be transferred.
    const moved = await tx.ticket.updateMany({
      where: { id: ticket.id, userId: user.id, checkedInAt: null, voidedAt: null },
      data: { userId: to.id, code: newCode },
    });
    if (moved.count === 0) throw new UserError("This ticket can't be sent right now. Refresh and try again.", 409);
    return tx.ticketTransfer.create({
      data: { ticketId: ticket.id, fromUserId: user.id, toUserId: to.id, oldCode: ticket.code },
    });
  });

  await audit({
    actorId: user.id,
    action: "TICKET_TRANSFERRED",
    targetType: "TICKET",
    targetId: ticket.id,
    summary: `Sent a ${ticket.event.title} ticket to ${to.name}`,
  });
  later(() => sendTicketTransferred(transfer.id));
  return { to: to.name };
}
