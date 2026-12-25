import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { buyerPrice, FREE_EVENT_FEE_KOBO, isAllFree, ticketFee } from "@/lib/pricing";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { balanceFor } from "@/lib/payouts";
import { confirmActivation, failActivation, startActivation } from "@/lib/activation";
import { updateEvent } from "@/lib/event-manage";
import { lowestPrice } from "@/lib/format";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

describe("7% service fee", () => {
  it("is added on top for the buyer, rounded to whole naira", () => {
    expect(ticketFee(200_000)).toBe(14_000); // N2,000 -> N140
    expect(buyerPrice(200_000)).toBe(214_000); // buyer pays N2,140
    expect(ticketFee(75_000)).toBe(5_300); // N750 -> N52.50 -> N53
    expect(ticketFee(0)).toBe(0);
  });

  it("is left out of listing prices: events show the organizer's round price", () => {
    expect(lowestPrice([{ priceKobo: 500_000 }, { priceKobo: 200_000 }])).toBe(200_000); // "From N2,000", not N2,140
    expect(lowestPrice([{ priceKobo: 0 }, { priceKobo: 200_000 }])).toBe(0);
    expect(lowestPrice([])).toBe(0);
  });

  it("is charged to the buyer while the organizer keeps the full price", async () => {
    const { ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 3 });
    expect(order.amountKobo).toBe(3 * 214_000);
    expect(order.feeKobo).toBe(3 * 14_000);
    await fulfillOrder(order.reference, order.amountKobo);
    const b = await balanceFor(organizer.id);
    expect(b.grossKobo - b.feeKobo).toBe(3 * 200_000);
  });

  it("isn't charged on free tickets", async () => {
    const { ticketType } = await makeEvent({ priceKobo: 0 });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 2 });
    expect(order).toMatchObject({ amountKobo: 0, feeKobo: 0 });
  });
});

describe("N500 free-event fee", () => {
  const input = (prices: number[]) => ({
    title: "Free Night",
    description: "A free event for everyone",
    category: "PARTY",
    venue: "Main Hall",
    startsAt: new Date(Date.now() + 7 * 864e5),
    endsAt: new Date(Date.now() + 7 * 864e5 + 5 * 3600e3),
    ticketTypes: prices.map((p, i) => ({ name: `T${i}`, priceNaira: p, quantity: 50 })),
  });

  /** A free event waiting for its fee, by an organizer who isn't verified (a verified one's would go live once paid). */
  async function unpaidFreeEvent() {
    const made = await makeEvent({ priceKobo: 0 });
    await prisma.event.update({ where: { id: made.event.id }, data: { status: "UNPAID", reviewedAt: null } });
    await prisma.user.update({ where: { id: made.organizer.id }, data: { organizerVerifiedAt: null } });
    return { ...made, organizer: { ...made.organizer, organizerVerifiedAt: null } };
  }

  it("knows which events are all free", () => {
    expect(isAllFree([{ priceKobo: 0 }, { priceKobo: 0 }])).toBe(true);
    expect(isAllFree([{ priceKobo: 0 }, { priceKobo: 100 }])).toBe(false);
  });

  it("sends the event to review once paid, and only once", async () => {
    const { event, organizer } = await unpaidFreeEvent();
    const a = await startActivation(await prisma.event.findUniqueOrThrow({ where: { id: event.id } }), organizer.id);
    expect(a.amountKobo).toBe(FREE_EVENT_FEE_KOBO);
    expect(await confirmActivation(a.reference, FREE_EVENT_FEE_KOBO)).toMatchObject({ ok: true, newlyPaid: true });
    expect(await confirmActivation(a.reference, FREE_EVENT_FEE_KOBO)).toMatchObject({ ok: true, newlyPaid: false });
    const after = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.status).toBe("PENDING");
    expect(after.activationPaidAt).not.toBeNull();
  });

  it("refuses an underpaid or failed fee", async () => {
    const { event, organizer } = await unpaidFreeEvent();
    const e = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    const a = await startActivation(e, organizer.id);
    expect(await confirmActivation(a.reference, 100)).toMatchObject({ ok: false, reason: "underpaid" });
    const b = await startActivation(e, organizer.id);
    await failActivation(b.reference);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe("UNPAID");
  });

  it("isn't asked for events that don't need it", async () => {
    const { event, organizer } = await makeEvent({ priceKobo: 0 }); // already APPROVED
    await expect(startActivation(event, organizer.id)).rejects.toThrow("doesn't need");
  });

  it("is needed when a paid event is edited to be all free, and not again after a rejection", async () => {
    const { event, organizer } = await makeEvent({ priceKobo: 200_000 });
    const tt = (await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } })).id;
    const freeInput = { ...input([0]), ticketTypes: [{ id: tt, name: "Regular", priceNaira: 0, quantity: 50 }] };

    const edited = await updateEvent(event.id, organizer, freeInput);
    expect(edited.status).toBe("UNPAID");

    const a = await startActivation(edited, organizer.id);
    await confirmActivation(a.reference, FREE_EVENT_FEE_KOBO);
    await prisma.event.update({ where: { id: event.id }, data: { status: "REJECTED", reviewNote: "Blurry flyer" } });

    const resubmitted = await updateEvent(event.id, organizer, freeInput);
    expect(resubmitted.status).toBe("PENDING"); // the fee belongs to the event
  });

  it("goes away if an unpaid event gets a paid ticket type", async () => {
    const { event, organizer } = await unpaidFreeEvent();
    const tt = (await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } })).id;
    const withPaid = { ...input([0]), ticketTypes: [{ id: tt, name: "Regular", priceNaira: 1000, quantity: 50 }] };
    expect((await updateEvent(event.id, organizer, withPaid)).status).toBe("PENDING");
  });

  it("isn't charged for events that were free before the fee existed", async () => {
    const { event, organizer } = await makeEvent({ priceKobo: 0 }); // approved, free, never paid
    const tt = (await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } })).id;
    const same = { ...input([0]), ticketTypes: [{ id: tt, name: "Regular", priceNaira: 0, quantity: 60 }] };
    expect((await updateEvent(event.id, organizer, same)).status).toBe("APPROVED");
  });
});
