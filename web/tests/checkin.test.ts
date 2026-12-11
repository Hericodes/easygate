import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { checkInTicket, guestList, hashCode } from "@/lib/checkin";
import { createOrder, fulfillOrder, refundOrder } from "@/lib/tickets";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

async function boughtTicket(quantity = 1) {
  const made = await makeEvent();
  const buyer = await makeUser({ name: "Ada Obi" });
  const { order } = await createOrder({ user: buyer, ticketTypeId: made.ticketType.id, quantity });
  await fulfillOrder(order.reference, order.amountKobo);
  const tickets = await prisma.ticket.findMany({ where: { orderId: order.id } });
  return { ...made, buyer, order, ticket: tickets[0] };
}

describe("checking tickets in at the gate", () => {
  it("lets a ticket in once", async () => {
    const { event, ticket } = await boughtTicket();
    expect(await checkInTicket(event.id, ticket.code)).toMatchObject({ result: "VALID", holder: "Ada Obi", ticketType: "Regular" });
    expect(await checkInTicket(event.id, ticket.code)).toMatchObject({ result: "ALREADY_USED" });
  });

  it("accepts typed codes with spaces or lower case", async () => {
    const { event, ticket } = await boughtTicket();
    expect(await checkInTicket(event.id, `  ${ticket.code.toLowerCase()} `)).toMatchObject({ result: "VALID" });
  });

  it("lets only one of several doors through for the same ticket", async () => {
    const { event, ticket } = await boughtTicket();
    const results = await Promise.all(Array.from({ length: 4 }, () => checkInTicket(event.id, ticket.code)));
    expect(results.filter((r) => r.result === "VALID")).toHaveLength(1);
    expect(results.filter((r) => r.result === "ALREADY_USED")).toHaveLength(3);
  });

  it("rejects tickets for another event, unknown codes and refunded tickets", async () => {
    const { ticket, order } = await boughtTicket();
    const other = await makeEvent();
    expect(await checkInTicket(other.event.id, ticket.code)).toMatchObject({ result: "WRONG_EVENT" });
    expect(await checkInTicket(other.event.id, "L4E-NOTAREALCODE")).toMatchObject({ result: "NOT_FOUND" });

    await refundOrder(order.id, "Refunded");
    expect(await checkInTicket(ticket.eventId, ticket.code)).toMatchObject({ result: "VOID" });
  });

  it("explains that an old code belongs to a ticket that was sent on", async () => {
    const { event, ticket, buyer } = await boughtTicket();
    const friend = await makeUser();
    await prisma.$transaction([
      prisma.ticket.update({ where: { id: ticket.id }, data: { code: "L4E-NEWCODE123456", userId: friend.id } }),
      prisma.ticketTransfer.create({ data: { ticketId: ticket.id, oldCode: ticket.code, fromUserId: buyer.id, toUserId: friend.id } }),
    ]);
    expect(await checkInTicket(event.id, ticket.code)).toMatchObject({ result: "VOID", reason: "This ticket was sent to someone else" });
    expect(await checkInTicket(event.id, "L4E-NEWCODE123456")).toMatchObject({ result: "VALID" });
  });

  it("keeps the scan time from an offline door", async () => {
    const { event, ticket } = await boughtTicket();
    const scannedAt = new Date(Date.now() - 20 * 60e3);
    await checkInTicket(event.id, ticket.code, scannedAt);
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).checkedInAt).toEqual(scannedAt);
  });
});

describe("offline guest list", () => {
  it("contains hashed codes only", async () => {
    const { event, ticket } = await boughtTicket(2);
    const list = await guestList(event.id);
    expect(list.tickets).toHaveLength(2);
    expect(list.tickets.map((t) => t.h)).toContain(hashCode(ticket.code));
    expect(JSON.stringify(list)).not.toContain(ticket.code);
  });
});
