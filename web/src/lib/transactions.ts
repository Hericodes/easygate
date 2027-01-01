import { prisma } from "./db";
import { getOrderHistory } from "./order-history";

/** One line in a student's transaction history. Amounts in kobo; `direction` says which way money moved. */
export type Transaction = {
  id: string;
  at: Date;
  kind: "payment" | "free" | "not_completed" | "refund_started" | "refunded" | "refund_asked" | "refund_declined" | "sent" | "received";
  title: string;
  detail: string;
  amountKobo: number;
  direction: "out" | "in" | "none";
  /** `hidden`: a private event, whose public page only its organizer can open. */
  event: { title: string; slug: string; hidden?: boolean };
  reference?: string;
  /** The order this line belongs to (for payment lines: actions such as asking for a refund). */
  orderId?: string;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Everything that happened with a student's money and tickets, newest first: payments, free tickets,
 * payments that didn't complete, refund requests and their answers, refunds sent and received, and
 * tickets sent to or received from friends. Worked out from orders and transfers (nothing extra is stored).
 */
export async function getTransactions(userId: string) {
  const [{ orders, summary }, transfers] = await Promise.all([
    getOrderHistory(userId),
    prisma.ticketTransfer.findMany({
      where: { OR: [{ fromUserId: userId }, { toUserId: userId }] },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        createdAt: true,
        fromUserId: true,
        fromUser: { select: { name: true } },
        toUser: { select: { name: true } },
        ticket: { select: { ticketType: { select: { name: true } }, event: { select: { title: true, slug: true } } } },
      },
    }),
  ]);

  const list: Transaction[] = [];
  for (const o of orders) {
    const event = { title: o.event.title, slug: o.event.slug, hidden: o.event.access === "PRIVATE" };
    const what = `${o.quantity} × ${o.ticketType.name}`;
    const base = { event, reference: o.reference, orderId: o.id };

    if (o.paidAt) {
      list.push(
        o.amountKobo > 0
          ? { ...base, id: `pay-${o.id}`, at: o.paidAt, kind: "payment", title: "Ticket payment", detail: `${what} · paid online`, amountKobo: o.amountKobo, direction: "out" }
          : { ...base, id: `free-${o.id}`, at: o.paidAt, kind: "free", title: `Got ${plural(o.quantity, "free ticket")}`, detail: what, amountKobo: 0, direction: "none" },
      );
    } else if (o.status !== "PAID") {
      list.push({
        ...base,
        id: `try-${o.id}`,
        at: o.createdAt,
        kind: "not_completed",
        title: o.status === "PENDING" ? "Payment in progress" : "Payment not completed",
        detail: o.status === "PENDING" ? `${what} · waiting for the payment` : `${what} · you weren't charged`,
        amountKobo: o.amountKobo,
        direction: "none",
      });
    }

    if (o.refundAskedAt) {
      list.push({ ...base, id: `ask-${o.id}`, at: o.refundAskedAt, kind: "refund_asked", title: "You asked for a refund", detail: o.refundAskReason ?? what, amountKobo: o.amountKobo, direction: "none" });
    }
    if (o.refundAskStatus === "DECLINED" && o.refundAskAnsweredAt) {
      list.push({ ...base, id: `declined-${o.id}`, at: o.refundAskAnsweredAt, kind: "refund_declined", title: "Refund request declined", detail: o.refundAskNote ?? "Your tickets still work.", amountKobo: 0, direction: "none" });
    }
    if (o.amountKobo > 0 && (o.status === "REFUND_PENDING" || o.status === "REFUNDED")) {
      const why = o.refundReason ?? what;
      if (o.refundRequestedAt && !(o.status === "REFUNDED" && o.refundedAt && o.refundedAt.getTime() - o.refundRequestedAt.getTime() < 60e3)) {
        list.push({ ...base, id: `refunding-${o.id}`, at: o.refundRequestedAt, kind: "refund_started", title: "Refund on its way", detail: `${why} · banks take 3 to 10 working days`, amountKobo: o.amountKobo, direction: "none" });
      }
      if (o.status === "REFUNDED" && o.refundedAt) {
        list.push({ ...base, id: `refunded-${o.id}`, at: o.refundedAt, kind: "refunded", title: "Refund received", detail: why, amountKobo: o.amountKobo, direction: "in" });
      }
    }
  }

  for (const t of transfers) {
    const sent = t.fromUserId === userId;
    list.push({
      id: `transfer-${t.id}`,
      at: t.createdAt,
      kind: sent ? "sent" : "received",
      title: sent ? `Sent a ticket to ${t.toUser.name}` : `${t.fromUser.name} sent you a ticket`,
      detail: `1 × ${t.ticket.ticketType.name}`,
      amountKobo: 0,
      direction: "none",
      event: { title: t.ticket.event.title, slug: t.ticket.event.slug },
    });
  }

  list.sort((a, b) => b.at.getTime() - a.at.getTime());
  const refundedKobo = orders.filter((o) => o.status === "REFUNDED").reduce((n, o) => n + o.amountKobo, 0);
  return { transactions: list, orders, summary: { ...summary, refundedKobo } };
}
