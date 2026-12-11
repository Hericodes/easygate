import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder, expireStaleHolds, fulfillOrder, refundOrder, releaseOrder } from "@/lib/tickets";
import { counts, makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

describe("seat holds", () => {
  it("holds seats while the buyer pays", async () => {
    const { ticketType } = await makeEvent({ quantity: 10 });
    const buyer = await makeUser();
    const { order } = await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2 });
    expect(order.status).toBe("PENDING");
    expect(order.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(await counts(ticketType.id)).toMatchObject({ sold: 0, held: 2 });
  });

  it("never sells more seats than exist", async () => {
    const { ticketType } = await makeEvent({ quantity: 3 });
    const a = await makeUser();
    const b = await makeUser();
    await createOrder({ user: a, ticketTypeId: ticketType.id, quantity: 2 });
    await expect(createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 2 })).rejects.toThrow("Not enough tickets left");
    await createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 1 });
    await expect(createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 })).rejects.toThrow("Sold out");
  });

  it("gives the last seat to exactly one of many buyers at once", async () => {
    const { ticketType } = await makeEvent({ quantity: 1 });
    const buyers = await Promise.all(Array.from({ length: 6 }, () => makeUser()));
    const results = await Promise.allSettled(buyers.map((user) => createOrder({ user, ticketTypeId: ticketType.id, quantity: 1 })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await counts(ticketType.id)).toMatchObject({ held: 1, sold: 0 });
  });

  it("limits how many tickets one account can get", async () => {
    const { ticketType } = await makeEvent({ maxPerUser: 3 });
    const buyer = await makeUser();
    await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2 });
    await expect(createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2 })).rejects.toThrow("1 more ticket");
    await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 });
    await expect(createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 })).rejects.toThrow("most tickets");
  });

  it("frees seats when a hold runs out", async () => {
    const { ticketType } = await makeEvent({ quantity: 2 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expireStaleHolds();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("EXPIRED");
    expect(await counts(ticketType.id)).toMatchObject({ held: 0 });
    // Someone else can buy them now.
    await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
  });

  it("frees seats when a payment fails", async () => {
    const { ticketType } = await makeEvent({ quantity: 2 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    expect(await releaseOrder(order.reference)).toBe(true);
    expect(await releaseOrder(order.reference)).toBe(false); // second call changes nothing
    expect(await counts(ticketType.id)).toMatchObject({ held: 0, sold: 0 });
  });
});

describe("confirming payments", () => {
  it("turns the hold into tickets, once", async () => {
    const { ticketType } = await makeEvent({ quantity: 5 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    const first = await fulfillOrder(order.reference, order.amountKobo);
    expect(first).toMatchObject({ ok: true, newlyPaid: true });
    // The redirect and the webhook both confirm the same payment.
    const second = await fulfillOrder(order.reference, order.amountKobo);
    expect(second).toMatchObject({ ok: true, newlyPaid: false });
    expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(2);
    expect(await counts(ticketType.id)).toMatchObject({ held: 0, sold: 2 });
  });

  it("issues tickets for a late payment if seats are still left", async () => {
    const { ticketType } = await makeEvent({ quantity: 5 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expireStaleHolds();
    expect(await fulfillOrder(order.reference, order.amountKobo)).toMatchObject({ ok: true, newlyPaid: true });
    expect(await counts(ticketType.id)).toMatchObject({ held: 0, sold: 1 });
  });

  it("refunds a late payment when the seats were sold to someone else", async () => {
    const { ticketType } = await makeEvent({ quantity: 1 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const other = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await fulfillOrder(other.order.reference, other.order.amountKobo);

    const late = await fulfillOrder(order.reference, order.amountKobo);
    expect(late).toMatchObject({ ok: false, reason: "sold-out", needsRefund: true });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("REFUND_PENDING");
    expect(await counts(ticketType.id)).toMatchObject({ held: 0, sold: 1 });
  });

  it("refuses to issue tickets when less than the price was paid", async () => {
    const { ticketType } = await makeEvent();
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    expect(await fulfillOrder(order.reference, order.amountKobo - 100)).toMatchObject({ ok: false, reason: "underpaid", needsRefund: true });
    expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(0);
    expect(await counts(ticketType.id)).toMatchObject({ held: 0, sold: 0 });
  });

  it("refunds a payment that arrives after the event was cancelled", async () => {
    const { event, ticketType } = await makeEvent();
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await prisma.event.update({ where: { id: event.id }, data: { cancelledAt: new Date() } });
    expect(await fulfillOrder(order.reference, order.amountKobo)).toMatchObject({ ok: false, reason: "cancelled", needsRefund: true });
  });

  it("won't sell tickets to a cancelled event", async () => {
    const { event, ticketType } = await makeEvent();
    await prisma.event.update({ where: { id: event.id }, data: { cancelledAt: new Date() } });
    await expect(createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 })).rejects.toThrow("cancelled");
  });
});

describe("free tickets", () => {
  it("are issued straight away", async () => {
    const { ticketType } = await makeEvent({ priceKobo: 0, quantity: 3 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    expect(order.status).toBe("PAID");
    expect(await prisma.ticket.count({ where: { orderId: order.id } })).toBe(2);
    expect(await counts(ticketType.id)).toMatchObject({ sold: 2, held: 0 });
  });

  it("need a confirmed email once email sending is set up", async () => {
    const { ticketType } = await makeEvent({ priceKobo: 0 });
    const unconfirmed = await makeUser({ verified: false });
    process.env.RESEND_API_KEY = "re_test";
    try {
      await expect(createOrder({ user: unconfirmed, ticketTypeId: ticketType.id, quantity: 1 })).rejects.toThrow("Confirm your email");
    } finally {
      process.env.RESEND_API_KEY = "";
    }
    // Without email sending there's no way to confirm, so it's allowed.
    await createOrder({ user: unconfirmed, ticketTypeId: ticketType.id, quantity: 1 });
  });
});

describe("refunds", () => {
  it("voids the tickets, puts the seats back and never refunds twice", async () => {
    const { ticketType } = await makeEvent({ quantity: 5 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    await fulfillOrder(order.reference, order.amountKobo);

    // No Paystack key in tests, so the mock payment is refunded at once.
    expect(await refundOrder(order.id, "Organizer asked")).toBe("REFUNDED");
    expect(await refundOrder(order.id, "Clicked again")).toBe("REFUNDED");

    const tickets = await prisma.ticket.findMany({ where: { orderId: order.id } });
    expect(tickets.every((t) => t.voidedAt)).toBe(true);
    expect(await counts(ticketType.id)).toMatchObject({ sold: 0, held: 0 });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after).toMatchObject({ status: "REFUNDED", refundReason: "Organizer asked" });
  });

  it("only refunds paid orders", async () => {
    const { ticketType } = await makeEvent();
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await expect(refundOrder(order.id, "nope")).rejects.toThrow("Only paid orders");
  });

  it("frees a refunded ticket's place in the per-account limit", async () => {
    const { ticketType } = await makeEvent({ maxPerUser: 1 });
    const buyer = await makeUser();
    const { order } = await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 });
    await fulfillOrder(order.reference, order.amountKobo);
    await refundOrder(order.id, "Changed plans");
    await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 });
  });
});
