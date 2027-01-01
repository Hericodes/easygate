import { beforeEach, expect, test, vi } from "vitest";
import { prisma } from "../src/lib/db";
import type { SessionUser } from "../src/lib/auth";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("../src/lib/auth")>()), getCurrentUser: async () => signedIn }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

const ticketPage = async (code: string) => {
  const { GET } = await import("../src/app/api/tickets/[code]/route");
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ code }) });
  return { status: res.status, body: await res.json() };
};
const transactions = async () => (await (await import("../src/app/api/transactions/route")).GET()).json();
const overview = async () => (await (await import("../src/app/api/account/route")).GET()).json();

const DAY = 864e5;
async function buy(userId: string, eventId: string, ticketTypeId: string, n: number, extra: object = {}) {
  const ref = `EG-${Math.random().toString(36).slice(2, 10)}`;
  return prisma.order.create({
    data: {
      reference: ref,
      quantity: n,
      amountKobo: 200_000 * n,
      status: "PAID",
      paidAt: new Date(Date.now() - 2 * DAY),
      userId,
      eventId,
      ticketTypeId,
      ...extra,
      tickets: { create: Array.from({ length: n }, (_, i) => ({ code: `${ref}-${i}`, userId, eventId, ticketTypeId })) },
    },
    include: { tickets: true },
  });
}

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

test("one ticket: a big QR code, the flyer, and nobody else's", async () => {
  const { event, ticketType: type } = await makeEvent({ priceKobo: 200_000 });
  const ada = await makeUser({ name: "Ada" });
  const order = await buy(ada.id, event.id, type.id, 2);
  const code = order.tickets[0].code;
  expect((await ticketPage(code)).status).toBe(401);

  signedIn = ada as SessionUser;
  const { body } = await ticketPage(code);
  expect(body.ticket).toMatchObject({
    code,
    holder: "Ada",
    valid: true,
    event: { slug: event.slug, title: event.title },
    order: { reference: order.reference, quantity: 2, amountKobo: 400_000, canAskForRefund: false, refundAskStatus: null },
  });
  expect(body.ticket.event).toHaveProperty("imageUrl");
  expect(body.ticket.qr).toMatch(/^data:image\/png/);

  signedIn = (await makeUser()) as SessionUser;
  expect((await ticketPage(code)).status).toBe(404);
});

test("the buyer can ask for a refund after the event changed, and someone they sent the ticket to can't", async () => {
  const { event, ticketType: type } = await makeEvent({ priceKobo: 200_000 });
  const [ada, bola] = [await makeUser({ name: "Ada" }), await makeUser({ name: "Bola" })];
  const order = await buy(ada.id, event.id, type.id, 1);
  await prisma.event.update({ where: { id: event.id }, data: { majorChangeAt: new Date() } });
  signedIn = ada as SessionUser;
  expect((await ticketPage(order.tickets[0].code)).body.ticket.order.canAskForRefund).toBe(true);

  const { transferTicket } = await import("../src/lib/transfer");
  await prisma.user.update({ where: { id: ada.id }, data: { emailVerifiedAt: new Date() } });
  await transferTicket({ ...ada, emailVerifiedAt: new Date() } as SessionUser, order.tickets[0].code, bola.email);
  expect((await ticketPage(order.tickets[0].code)).body).toEqual({ sent: { to: "Bola", title: event.title } });

  signedIn = bola as SessionUser;
  const mine = await prisma.ticket.findFirstOrThrow({ where: { userId: bola.id } });
  expect((await ticketPage(mine.code)).body.ticket).toMatchObject({ holder: "Bola", order: null });
});

test("a refunded ticket says why", async () => {
  const { event, ticketType: type } = await makeEvent({ priceKobo: 200_000 });
  const ada = await makeUser();
  const order = await buy(ada.id, event.id, type.id, 1, { status: "REFUNDED", refundReason: "Event cancelled", refundedAt: new Date() });
  await prisma.ticket.updateMany({ data: { voidedAt: new Date() } });
  signedIn = ada as SessionUser;
  expect((await ticketPage(order.tickets[0].code)).body.ticket).toMatchObject({ valid: false, refundReason: "Event cancelled" });
});

test("transactions: payments out, refunds in, and where each order stands", async () => {
  const { event, ticketType: type } = await makeEvent({ priceKobo: 200_000 });
  const [ada, bola] = [await makeUser({ name: "Ada" }), await makeUser({ name: "Bola" })];
  await buy(ada.id, event.id, type.id, 1);
  await buy(ada.id, event.id, type.id, 1, { status: "REFUNDED", refundReason: "Event cancelled", refundRequestedAt: new Date(), refundedAt: new Date() });
  await prisma.event.update({ where: { id: event.id }, data: { majorChangeAt: new Date() } });
  const gift = await buy(bola.id, event.id, type.id, 1);
  await prisma.ticketTransfer.create({ data: { oldCode: "OLD", ticketId: gift.tickets[0].id, fromUserId: bola.id, toUserId: ada.id } });

  signedIn = ada as SessionUser;
  const { transactions: list, summary } = await transactions();
  expect(summary).toMatchObject({ totalSpentKobo: 200_000, refundedKobo: 200_000, ticketsBought: 1 });
  expect(list.map((t: { kind: string }) => t.kind).sort()).toEqual(["payment", "payment", "received", "refunded"]);
  const paid = list.filter((t: { kind: string }) => t.kind === "payment");
  expect(paid.map((t: { order: { status: string; canAskForRefund: boolean } }) => [t.order.status, t.order.canAskForRefund]).sort()).toEqual([
    ["PAID", true],
    ["REFUNDED", false],
  ]);
  const gifted = list.find((t: { kind: string }) => t.kind === "received");
  expect(gifted).toMatchObject({ title: "Bola sent you a ticket", order: null });
  // Newest first.
  expect([...list].sort((a, b) => b.at.localeCompare(a.at)).map((t) => t.id)).toEqual(list.map((t: { id: string }) => t.id));
});

test("profile numbers, next event, and what organizers see", async () => {
  const { event, ticketType: type, organizer } = await makeEvent({ priceKobo: 200_000 });
  const ada = await makeUser();
  await buy(ada.id, event.id, type.id, 2);
  await prisma.savedEvent.create({ data: { userId: ada.id, eventId: event.id } });
  await prisma.eventStaff.create({ data: { userId: ada.id, eventId: event.id } });
  await prisma.organizerApplication.create({ data: { userId: ada.id, orgName: "Ada Shows", phone: "080", eventTypes: "Parties", status: "PENDING" } });

  signedIn = ada as SessionUser;
  const mine = await overview();
  expect(mine).toMatchObject({
    stats: { ticketsBought: 2, upcoming: 2, eventsAttended: 0, totalSpentKobo: 400_000 },
    nextTicket: { event: { title: event.title } },
    hosted: 0,
    applicationPending: true,
    savedCount: 1,
    doorDuty: 1,
  });
  expect(new Date(mine.joinedAt).getTime()).toBeGreaterThan(Date.now() - DAY);

  signedIn = organizer as SessionUser;
  expect(await overview()).toMatchObject({ hosted: 1, nextTicket: null, applicationPending: false });
});
