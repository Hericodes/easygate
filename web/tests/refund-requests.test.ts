import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { updateEvent } from "@/lib/event-manage";
import { ASK_INCLUDE, askForRefund, canAskForRefund, decideRefundAsk } from "@/lib/refund-requests";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

/** A buyer with a paid order of 2 x N2,000 tickets (N4,280 paid with the service fee). */
async function paidOrder() {
  const made = await makeEvent({ priceKobo: 200_000 });
  const buyer = await makeUser();
  const { order } = await createOrder({ user: buyer, ticketTypeId: made.ticketType.id, quantity: 2 });
  await fulfillOrder(order.reference, order.amountKobo);
  return { ...made, buyer, order };
}

/** The organizer edits the event, changing the venue and/or start time. */
async function changeEvent(eventId: string, organizer: Awaited<ReturnType<typeof makeUser>>, change: { venue?: string; startsAt?: Date }) {
  const e = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { ticketTypes: true } });
  return updateEvent(eventId, organizer, {
    title: e.title,
    description: e.description,
    category: e.category,
    venue: change.venue ?? e.venue,
    startsAt: change.startsAt ?? e.startsAt,
    endsAt: new Date((change.startsAt ?? e.startsAt).getTime() + 5 * 3600e3),
    ticketTypes: e.ticketTypes.map((t) => ({ id: t.id, name: t.name, priceNaira: t.priceKobo / 100, quantity: t.quantity })),
  });
}

const check = async (orderId: string) => canAskForRefund(await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: ASK_INCLUDE }));

describe("asking for a refund", () => {
  it("isn't offered when the event hasn't changed", async () => {
    const { order, buyer } = await paidOrder();
    expect(await check(order.id)).toMatchObject({ ok: false });
    await expect(askForRefund(buyer, order.reference, "Something else")).rejects.toThrow("date, time or venue");
  });

  it("is offered after the venue or start time changes, and only once", async () => {
    const { order, buyer, event, organizer } = await paidOrder();
    await changeEvent(event.id, organizer, { venue: "New Hall" });
    expect(await check(order.id)).toEqual({ ok: true });

    await askForRefund(buyer, order.reference, "I can't get to the new venue");
    const asked = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(asked).toMatchObject({ status: "PAID", refundAskStatus: "PENDING", refundAskReason: "I can't get to the new venue" });
    await expect(askForRefund(buyer, order.reference, "Something else")).rejects.toThrow("already asked");
  });

  it("isn't offered to people who bought after the change", async () => {
    const { event, organizer, ticketType } = await makeEvent({ priceKobo: 200_000 });
    await changeEvent(event.id, organizer, { startsAt: new Date(Date.now() + 10 * 864e5) });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await fulfillOrder(order.reference, order.amountKobo);
    expect(await check(order.id)).toMatchObject({ ok: false });
  });

  it("isn't offered once a ticket was used, sent to someone, or the event started", async () => {
    const { order, event, organizer } = await paidOrder();
    await changeEvent(event.id, organizer, { venue: "New Hall" });
    const [t1] = await prisma.ticket.findMany({ where: { orderId: order.id } });

    await prisma.ticket.update({ where: { id: t1.id }, data: { checkedInAt: new Date() } });
    expect(await check(order.id)).toMatchObject({ ok: false, why: expect.stringContaining("used") });

    await prisma.ticket.update({ where: { id: t1.id }, data: { checkedInAt: null, userId: (await makeUser()).id } });
    expect(await check(order.id)).toMatchObject({ ok: false, why: expect.stringContaining("someone else") });

    await prisma.ticket.update({ where: { id: t1.id }, data: { userId: order.userId } });
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 60e3) } });
    expect(await check(order.id)).toMatchObject({ ok: false, why: expect.stringContaining("started") });
  });

  it("only the buyer can ask", async () => {
    const { order, event, organizer } = await paidOrder();
    await changeEvent(event.id, organizer, { venue: "New Hall" });
    await expect(askForRefund(await makeUser(), order.reference, "Something else")).rejects.toThrow("not found");
  });
});

describe("answering a refund request", () => {
  async function asked() {
    const made = await paidOrder();
    await changeEvent(made.event.id, made.organizer, { venue: "New Hall" });
    await askForRefund(made.buyer, made.order.reference, "I can't get to the new venue");
    return { ...made, admin: await makeUser({ role: "ADMIN" }) };
  }

  it("approving refunds everything the buyer paid and stops the tickets working", async () => {
    const { order, admin } = await asked();
    expect(order.amountKobo).toBe(2 * 214_000); // service fee included
    await decideRefundAsk(admin, order.id, true);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { tickets: true } });
    expect(after.status).toBe("REFUNDED"); // instantly, without the payment hub in tests
    expect(after.refundAskStatus).toBe("APPROVED");
    expect(after.tickets.every((t) => t.voidedAt)).toBe(true);
    await expect(decideRefundAsk(admin, order.id, true)).rejects.toThrow("already answered");
  });

  it("declining needs a reason the buyer sees, and the buyer can't ask again", async () => {
    const { order, buyer, admin } = await asked();
    await expect(decideRefundAsk(admin, order.id, false)).rejects.toThrow("why");
    await decideRefundAsk(admin, order.id, false, "The new venue is next door to the old one");
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after).toMatchObject({ status: "PAID", refundAskStatus: "DECLINED", refundAskNote: "The new venue is next door to the old one" });
    await expect(askForRefund(buyer, order.reference, "Something else")).rejects.toThrow("declined");
  });
});
