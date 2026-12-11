import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { listUpcomingEvents, topEvents } from "@/lib/events";
import { createOrder, fulfillOrder, refundOrder } from "@/lib/tickets";
import { getTransactions } from "@/lib/transactions";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

describe("ended events", () => {
  it("leave the lists at their end time, not 6 hours after they start", async () => {
    const { event } = await makeEvent();
    const ids = async () => (await listUpcomingEvents({})).events.map((e) => e.id);
    expect(await ids()).toContain(event.id);

    // Started an hour ago and ended a minute ago: gone, even though it started less than 6 hours ago.
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 3600e3), endsAt: new Date(Date.now() - 60e3) } });
    expect(await ids()).not.toContain(event.id);

    // A long event that started yesterday but ends tonight is still on.
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 864e5), endsAt: new Date(Date.now() + 3600e3) } });
    expect(await ids()).toContain(event.id);
  });
});

describe("top events", () => {
  it("ranks this week's events by tickets taken, then tops up with later ones", async () => {
    const quiet = await makeEvent({ quantity: 50 });
    const busy = await makeEvent({ quantity: 50 });
    const later = await makeEvent({ quantity: 50 });
    await prisma.event.update({ where: { id: later.event.id }, data: { startsAt: new Date(Date.now() + 20 * 864e5) } });
    await prisma.ticketType.update({ where: { id: busy.ticketType.id }, data: { sold: 30 } });
    await prisma.ticketType.update({ where: { id: quiet.ticketType.id }, data: { sold: 2 } });
    await prisma.ticketType.update({ where: { id: later.ticketType.id }, data: { sold: 45 } });

    const top = await topEvents({});
    expect(top.map((e) => e.id)).toEqual([busy.event.id, quiet.event.id, later.event.id]);
    expect(top[0]).toMatchObject({ going: 30, thisWeek: true });
    expect(top[2].thisWeek).toBe(false);
  });
});

describe("transaction history", () => {
  it("shows the payment and the refund as separate lines, newest first", async () => {
    const { ticketType } = await makeEvent({ priceKobo: 200_000 });
    const buyer = await makeUser();
    const { order } = await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 });
    await fulfillOrder(order.reference, order.amountKobo);
    await refundOrder(order.id, "The event was cancelled");

    const { transactions, summary } = await getTransactions(buyer.id);
    const kinds = transactions.map((t) => t.kind);
    expect(kinds).toContain("payment");
    expect(kinds).toContain("refunded");
    expect(transactions.find((t) => t.kind === "payment")).toMatchObject({ amountKobo: 214_000, direction: "out" });
    expect(transactions.find((t) => t.kind === "refunded")).toMatchObject({ amountKobo: 214_000, direction: "in" });
    expect(kinds.indexOf("refunded")).toBeLessThan(kinds.indexOf("payment"));
    expect(summary.refundedKobo).toBe(214_000);
  });

  it("includes payments that didn't complete, marked as not charged", async () => {
    const { ticketType } = await makeEvent({ priceKobo: 200_000 });
    const buyer = await makeUser();
    const { order } = await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 1 });
    await prisma.order.update({ where: { id: order.id }, data: { status: "EXPIRED" } });
    const { transactions } = await getTransactions(buyer.id);
    expect(transactions).toEqual([expect.objectContaining({ kind: "not_completed", title: "Payment not completed", direction: "none" })]);
  });
});
