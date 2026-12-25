import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { createOrder } from "@/lib/tickets";
import { balanceFor } from "@/lib/payouts";
import { discountPerTicket, priceOrder } from "@/lib/promo";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));

// The order route reads the tracking-link cookie; there is none here.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const codesRoute = await import("@/app/api/organizer/events/[id]/promo-codes/route");
const { POST: quote } = await import("@/app/api/orders/quote/route");
const { POST: order } = await import("@/app/api/orders/route");

const req = (method: string, body?: unknown, query = "") =>
  new Request(`http://localhost/x${query}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

async function promo(eventId: string, data: { code?: string; percentOff?: number; amountOffKobo?: number; maxUses?: number; endsAt?: Date; ticketTypeIds?: string[]; active?: boolean }) {
  return prisma.promoCode.create({ data: { eventId, code: data.code ?? "EARLYBIRD", ...data } });
}

describe("promo code prices", () => {
  it("takes the discount off the ticket price and works out the 7% fee on what's left", () => {
    // N2,000 at 20% off: N1,600 + N112 fee = N1,712 each
    expect(priceOrder(200_000, 2, { percentOff: 20, amountOffKobo: null })).toEqual({ subtotalKobo: 400_000, discountKobo: 80_000, feeKobo: 22_400, amountKobo: 342_400 });
    // N500 off a N2,000 ticket: N1,500 + N105 fee
    expect(priceOrder(200_000, 1, { percentOff: null, amountOffKobo: 50_000 })).toEqual({ subtotalKobo: 200_000, discountKobo: 50_000, feeKobo: 10_500, amountKobo: 160_500 });
    // No code: the usual price
    expect(priceOrder(200_000, 1)).toEqual({ subtotalKobo: 200_000, discountKobo: 0, feeKobo: 14_000, amountKobo: 214_000 });
  });

  it("never takes more than 90% off a ticket", () => {
    expect(discountPerTicket(200_000, { percentOff: null, amountOffKobo: 500_000 })).toBe(180_000);
    expect(discountPerTicket(150_00, { percentOff: 90, amountOffKobo: null })).toBe(135_00);
    expect(discountPerTicket(0, { percentOff: 50, amountOffKobo: null })).toBe(0);
  });
});

describe("ordering with a promo code", () => {
  it("records the discount; the organizer earns the discounted price and the fee shrinks with it", async () => {
    const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
    const code = await promo(event.id, { percentOff: 20 });
    const buyer = await makeUser();
    const { order: o, promo: used } = await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2, promoCode: "earlybird " });
    expect(used?.id).toBe(code.id);
    expect(o).toMatchObject({ amountKobo: 342_400, feeKobo: 22_400, discountKobo: 80_000, promoCodeId: code.id, status: "PENDING" });

    await prisma.order.update({ where: { id: o.id }, data: { status: "PAID", paidAt: new Date() } });
    expect((await balanceFor(organizer.id)).earnedKobo).toBe(320_000); // 2 x N1,600
  });

  it("refuses codes that are wrong, paused, ended, for other tickets, or would leave under N100 to pay", async () => {
    const { event, ticketType } = await makeEvent({ priceKobo: 200_000 });
    const other = await prisma.ticketType.create({ data: { eventId: event.id, name: "VIP", priceKobo: 500_000, quantity: 5 } });
    const cheap = await prisma.ticketType.create({ data: { eventId: event.id, name: "Student", priceKobo: 500_00, quantity: 5 } });
    const free = await prisma.ticketType.create({ data: { eventId: event.id, name: "Guest", priceKobo: 0, quantity: 5 } });
    await promo(event.id, { code: "PAUSED", percentOff: 10, active: false });
    await promo(event.id, { code: "OLD", percentOff: 10, endsAt: new Date(Date.now() - 60_000) });
    await promo(event.id, { code: "VIPONLY", percentOff: 10, ticketTypeIds: [other.id] });
    await promo(event.id, { code: "BIG", percentOff: 90 });
    const buyer = await makeUser();
    const tryCode = (promoCode: string, ticketTypeId = ticketType.id) => createOrder({ user: buyer, ticketTypeId, quantity: 1, promoCode });

    await expect(tryCode("NOPE")).rejects.toThrow("isn't valid for this event");
    await expect(tryCode("PAUSED")).rejects.toThrow("isn't valid for this event");
    await expect(tryCode("OLD")).rejects.toThrow("expired");
    await expect(tryCode("VIPONLY")).rejects.toThrow("doesn't work on Regular tickets");
    await expect(tryCode("BIG", cheap.id)).rejects.toThrow("under ₦100");
    await expect(tryCode("BIG", free.id)).rejects.toThrow("Free tickets don't need a promo code");
    // Nothing was held by the refused orders.
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } })).held).toBe(0);
  });

  it("counts uses in tickets, including ones being paid for, and frees them when a hold runs out", async () => {
    const { event, ticketType } = await makeEvent({ priceKobo: 200_000, quantity: 20 });
    await promo(event.id, { percentOff: 10, maxUses: 3 });
    const [a, b] = [await makeUser(), await makeUser()];
    const first = await createOrder({ user: a, ticketTypeId: ticketType.id, quantity: 2, promoCode: "EARLYBIRD" });
    await expect(createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 2, promoCode: "EARLYBIRD" })).rejects.toThrow("has 1 use left");
    await createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 1, promoCode: "EARLYBIRD" });
    await expect(createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 1, promoCode: "EARLYBIRD" })).rejects.toThrow("used up");

    // The first buyer's hold runs out: their 2 uses come back.
    await prisma.order.update({ where: { id: first.order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(createOrder({ user: b, ticketTypeId: ticketType.id, quantity: 2, promoCode: "EARLYBIRD" })).resolves.toBeTruthy();
  });
});

describe("checkout: the price with a code, and placing the order", () => {
  it("quotes the same numbers the order then charges", async () => {
    const { event, ticketType } = await makeEvent({ priceKobo: 200_000 });
    await promo(event.id, { amountOffKobo: 50_000 });
    signedIn = await makeUser();

    const q = await quote(req("POST", { ticketTypeId: ticketType.id, quantity: 2, promoCode: "earlybird" }));
    expect(q.status).toBe(200);
    expect(await q.json()).toEqual({ code: "EARLYBIRD", label: "₦500 off", subtotalKobo: 400_000, discountKobo: 100_000, feeKobo: 21_000, amountKobo: 321_000 });

    const bad = await quote(req("POST", { ticketTypeId: ticketType.id, quantity: 1, promoCode: "WRONG" }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch("isn't valid");

    const placed = await order(req("POST", { ticketTypeId: ticketType.id, quantity: 2, promoCode: "EARLYBIRD" }));
    expect(placed.status).toBe(200);
    const { reference } = await placed.json();
    expect(await prisma.order.findUniqueOrThrow({ where: { reference } })).toMatchObject({ amountKobo: 321_000, discountKobo: 100_000, feeKobo: 21_000 });
  });

  it("needs a signed-in buyer to check a code", async () => {
    const { ticketType } = await makeEvent();
    expect((await quote(req("POST", { ticketTypeId: ticketType.id, quantity: 1, promoCode: "X" }))).status).toBe(401);
  });
});

describe("organizers managing promo codes", () => {
  it("creates, pauses and deletes codes on their own event only", async () => {
    const { event, ticketType, organizer } = await makeEvent();
    signedIn = organizer;
    const made = await codesRoute.POST(req("POST", { code: "early-bird", kind: "percent", value: 20, maxUses: 50, ticketTypeIds: [ticketType.id] }), ctx(event.id));
    expect(made.status).toBe(200);
    const [code] = (await made.json()).codes;
    // Choosing every paid type is stored as "all", so ticket types added later are included.
    expect(code).toMatchObject({ code: "EARLY-BIRD", percentOff: 20, amountOffKobo: null, maxUses: 50, ticketTypeIds: [], active: true, used: 0 });

    const dup = await codesRoute.POST(req("POST", { code: "EARLY-BIRD", kind: "naira", value: 500 }), ctx(event.id));
    expect((await dup.json()).error).toMatch("already has a code called EARLY-BIRD");

    const paused = await codesRoute.PATCH(req("PATCH", { codeId: code.id, active: false }), ctx(event.id));
    expect((await paused.json()).codes[0].active).toBe(false);

    signedIn = await makeUser({ role: "ORGANIZER" });
    expect((await codesRoute.DELETE(req("DELETE", undefined, `?codeId=${code.id}`), ctx(event.id))).status).toBe(403);
    signedIn = organizer;
    expect((await codesRoute.DELETE(req("DELETE", undefined, `?codeId=${code.id}`), ctx(event.id))).status).toBe(200);
    expect(await prisma.promoCode.count()).toBe(0);
  });

  it("checks the discount: 1-90 percent, whole naira, a future end date, and paid tickets only", async () => {
    const { event, organizer } = await makeEvent();
    signedIn = organizer;
    const create = async (body: object) => (await (await codesRoute.POST(req("POST", { code: "SAVE", ...body }), ctx(event.id))).json()).error;
    expect(await create({ kind: "percent", value: 95 })).toMatch("1 to 90");
    expect(await create({ kind: "percent", value: 12.5 })).toMatch("1 to 90");
    expect(await create({ kind: "naira", value: 99.5 })).toMatch("whole naira");
    expect(await create({ kind: "percent", value: 10, endsAt: new Date(Date.now() - 1000).toISOString() })).toMatch("already passed");
    expect(await create({ kind: "percent", value: 10, code: "a!" })).toMatch("3 to 20 letters");

    const freeEvent = await makeEvent({ priceKobo: 0 });
    signedIn = freeEvent.organizer;
    const res = await codesRoute.POST(req("POST", { code: "SAVE", kind: "percent", value: 10 }), ctx(freeEvent.event.id));
    expect((await res.json()).error).toMatch("all free");
  });

  it("keeps a code people ordered with: it can be paused, not deleted", async () => {
    const { event, ticketType, organizer } = await makeEvent();
    const code = await promo(event.id, { percentOff: 10 });
    await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1, promoCode: code.code });
    signedIn = organizer;
    const res = await codesRoute.DELETE(req("DELETE", undefined, `?codeId=${code.id}`), ctx(event.id));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch("Pause it instead");
  });
});
