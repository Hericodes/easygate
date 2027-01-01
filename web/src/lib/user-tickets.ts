import QRCode from "qrcode";
import { prisma } from "./db";
import { hasEnded } from "./format";
import { ASK_INCLUDE, canAskForRefund } from "./refund-requests";

const EVENT = { title: true, slug: true, venue: true, campus: true, startsAt: true, endsAt: true, cancelledAt: true, category: true, imageUrl: true } as const;

export async function getUserTickets(userId: string) {
  const tickets = await prisma.ticket.findMany({
    where: { userId },
    include: {
      event: { select: EVENT },
      ticketType: { select: { name: true } },
    },
    orderBy: { event: { startsAt: "asc" } },
  });
  return Promise.all(
    tickets.map(async (t) => ({
      ...t,
      qr: await QRCode.toDataURL(t.code, { margin: 1, width: 240 }),
    })),
  );
}

/**
 * One of your tickets, for its own page: a big QR code, and (if you bought it) where a refund request stands.
 * `{ sent }` if you sent it to a friend, null if it isn't yours.
 */
export async function getTicketPage(user: { id: string; name: string }, code: string) {
  const ticket = await prisma.ticket.findUnique({
    where: { code },
    include: { event: { select: EVENT }, ticketType: { select: { name: true } }, order: { include: ASK_INCLUDE } },
  });
  if (!ticket || ticket.userId !== user.id) {
    const sent = await prisma.ticketTransfer.findFirst({
      where: { oldCode: code, fromUserId: user.id },
      select: { toUser: { select: { name: true } }, ticket: { select: { event: { select: { title: true } } } } },
    });
    return sent ? { sent: { to: sent.toUser.name, title: sent.ticket.event.title } } : null;
  }
  const { order, event } = ticket;
  return {
    ticket: {
      code: ticket.code,
      checkedInAt: ticket.checkedInAt,
      voidedAt: ticket.voidedAt,
      createdAt: ticket.createdAt,
      event,
      ticketType: ticket.ticketType,
      holder: user.name,
      qr: await QRCode.toDataURL(ticket.code, { margin: 1, width: 480 }),
      valid: !ticket.checkedInAt && !ticket.voidedAt && !hasEnded(event) && !event.cancelledAt,
      refundReason: ticket.voidedAt ? order.refundReason : null,
      // Only the buyer can ask for their money back (someone who was sent the ticket didn't pay for it).
      order:
        order.userId === user.id
          ? {
              reference: order.reference,
              quantity: order.quantity,
              amountKobo: order.amountKobo,
              refundAskStatus: order.refundAskStatus,
              refundAskNote: order.refundAskNote,
              canAskForRefund: canAskForRefund(order).ok,
            }
          : null,
    },
  };
}
