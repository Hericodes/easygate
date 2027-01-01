import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { eventInput } from "@/lib/event-input";
import { cancelEvent, updateEvent } from "@/lib/event-manage";
import { changeSharedLink, guestsCsv, listGuests, removeGuest } from "@/lib/event-access";
import { guestRegistration, notPaidPath, paidPath } from "@/lib/guest-orders";
import { guestToken, newRowId, tokenHashFor } from "@/lib/guest-tokens";
import { accountGuestEvents, registrationByToken } from "@/lib/guests";
import { confirmPayment } from "@/lib/payments";
import { balanceFor } from "@/lib/payouts";
import { buyerPrice } from "@/lib/pricing";
import { askForRefund, decideRefundAsk } from "@/lib/refund-requests";
import { createOrder, releaseOrder } from "@/lib/tickets";
import { makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }), cookies: async () => ({ get: () => undefined }) }));
const sent: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(async (m) => Boolean(sent.push(m))),
  sendEmails: vi.fn(async (ms) => {
    sent.push(...ms);
    return ms.map(() => true);
  }),
}));
const { POST: register } = await import("@/app/api/register/route");

const PRICE = 200_000;
const TOTAL = buyerPrice(PRICE);
const rid = () => crypto.randomBytes(4).toString("hex");

beforeEach(async () => {
  await resetDb();
  signedIn = null;
  sent.length = 0;
});

async function paidEvent(over: { access?: "CODE" | "PRIVATE"; quantity?: number; priceKobo?: number; maxUses?: number; linkMode?: "SHARED" | "PERSONAL"; guestsNeedAccount?: boolean } = {}) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const access = over.access ?? "CODE";
  const event = await prisma.event.create({
    data: {
      slug: `p-${rid()}`,
      title: "Masterclass",
      description: "Learn",
      category: "CONFERENCE",
      campus: "OOU",
      venue: "Online",
      startsAt: new Date(Date.now() + 3 * 864e5),
      endsAt: new Date(Date.now() + 3 * 864e5 + 7200e3),
      status: "APPROVED",
      access,
      linkMode: access === "PRIVATE" ? (over.linkMode ?? "SHARED") : null,
      maxPerUser: 1,
      guestsNeedAccount: over.guestsNeedAccount ?? false,
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Guest", priceKobo: over.priceKobo ?? PRICE, quantity: over.quantity ?? 10 } },
      ...(access === "CODE" ? { accessCodes: { create: { code: "TEAM", maxUses: over.maxUses ?? null } } } : {}),
    },
    include: { ticketTypes: true },
  });
  return { event, organizer, type: event.ticketTypes[0] };
}

async function invite(eventId: string, kind: "SHARED" | "PERSONAL") {
  if (kind === "SHARED") {
    await changeSharedLink(eventId, "create");
    return guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId } })).id);
  }
  const id = newRowId();
  await prisma.eventInvite.create({ data: { id, eventId, kind: "PERSONAL", email: "someone@guest.test", tokenHash: tokenHashFor("invite", id) } });
  return guestToken("invite", id);
}

const post = async (body: object, as: SessionUser | null) => {
  signedIn = as;
  const res = await register(new Request("http://x/api/register", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
/** Starts a payment and returns its order reference. */
const start = async (body: object, as: SessionUser) => {
  const r = await post(body, as);
  expect(r).toMatchObject({ status: 200, body: { payUrl: expect.stringContaining("reference=") } });
  return new URL(r.body.payUrl, "http://x").searchParams.get("reference")!;
};
const seats = (id: string) => prisma.ticketType.findUniqueOrThrow({ where: { id }, select: { sold: true, held: true } });
const order = (reference: string) => prisma.order.findUniqueOrThrow({ where: { reference } });

describe("paying for a place", () => {
  it("holds a place, and only makes the guest page once the payment is confirmed", async () => {
    const { event, organizer, type } = await paidEvent();
    const body = { slug: event.slug, code: "team" };
    expect((await post(body, null)).status).toBe(401);
    expect((await post({ ...body, name: "Ada Obi", email: "ada@guest.test" }, null)).status).toBe(401);
    expect((await post({ ...body, code: "NOPE" }, await makeUser())).status).toBe(400);
    expect(await prisma.order.count()).toBe(0);

    const ada = await makeUser();
    const ref = await start(body, ada);
    expect(await seats(type.id)).toEqual({ sold: 0, held: 1 });
    expect(await order(ref)).toMatchObject({ status: "PENDING", amountKobo: TOTAL, feeKobo: TOTAL - PRICE, quantity: 1 });
    expect(await prisma.registration.count()).toBe(0);

    // The hub's webhook and the buyer's return often arrive together.
    const both = await Promise.all([confirmPayment(ref, TOTAL), confirmPayment(ref, TOTAL)]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect(await seats(type.id)).toEqual({ sold: 1, held: 0 });
    expect(await prisma.ticket.count()).toBe(0);
    const reg = await prisma.registration.findFirstOrThrow();
    expect(reg).toMatchObject({ userId: ada.id, email: ada.email, status: "CONFIRMED" });
    const page = await paidPath(ref);
    expect(await registrationByToken(page.split("/").pop()!)).not.toBeNull();
    expect(await accountGuestEvents(ada)).toHaveLength(1);
    await vi.waitFor(() => expect(sent.filter((m) => m.to === ada.email)).toHaveLength(1));
    expect(sent[0].text).toContain(ref);

    // The organizer earns the full price, and sees what was paid.
    expect((await balanceFor(organizer.id)).earnedKobo).toBe(PRICE);
    const guests = await listGuests(event.id);
    expect(guests[0].paidKobo).toBe(TOTAL);
    expect(guestsCsv(guests)).toContain(String(TOTAL / 100));
    // Coming back doesn't charge again.
    expect((await post(body, ada)).body).toMatchObject({ already: true, guestPath: page });
  });

  it("can't be underpaid, or got through the free registration or the normal ticket checkout", async () => {
    const { event, type } = await paidEvent();
    const ada = await makeUser();
    await expect(createOrder({ user: ada, ticketTypeId: type.id, quantity: 1 })).rejects.toThrow();
    const ref = await start({ slug: event.slug, code: "TEAM" }, ada);
    expect((await confirmPayment(ref, TOTAL - 100)).ok).toBe(false);
    expect(await prisma.registration.count()).toBe(0);
  });

  it("gives the place back and sends the guest back to try again when the payment fails", async () => {
    const { event, type } = await paidEvent();
    const ref = await start({ slug: event.slug, code: "TEAM" }, await makeUser());
    await releaseOrder(ref);
    expect(await seats(type.id)).toEqual({ sold: 0, held: 0 });
    expect(await notPaidPath(ref)).toBe(`/events/${event.slug}?code=TEAM&payment=failed#tickets`);
  });

  it("refunds the second payment when someone pays twice", async () => {
    const { event, type } = await paidEvent();
    const ada = await makeUser();
    const first = await start({ slug: event.slug, code: "TEAM" }, ada);
    const second = await start({ slug: event.slug, code: "TEAM" }, ada);
    expect((await order(first)).status).toBe("EXPIRED");
    expect(await seats(type.id)).toEqual({ sold: 0, held: 1 });
    expect((await confirmPayment(second, TOTAL)).ok).toBe(true);
    expect(await confirmPayment(first, TOTAL)).toMatchObject({ ok: false, reason: "already-registered" });
    await vi.waitFor(async () => expect((await order(first)).status).toBe("REFUNDED"));
    expect((await order(second)).status).toBe("PAID");
    expect(await seats(type.id)).toEqual({ sold: 1, held: 0 });
    expect(await prisma.registration.count({ where: { status: "CONFIRMED" } })).toBe(1);
  });

  it("asks for a confirmed email when the event needs an account", async () => {
    const { event } = await paidEvent({ guestsNeedAccount: true });
    expect((await post({ slug: event.slug, code: "TEAM" }, await makeUser({ verified: false }))).status).toBe(401);
    await start({ slug: event.slug, code: "TEAM" }, await makeUser());
  });
});

describe("limits", () => {
  it("never sells more places than there are, and lets someone finish their own unfinished payment", async () => {
    const { event, type } = await paidEvent({ quantity: 1 });
    const people = [await makeUser(), await makeUser(), await makeUser()];
    signedIn = null;
    const ref = await start({ slug: event.slug, code: "TEAM" }, people[0]);
    expect((await post({ slug: event.slug, code: "TEAM" }, people[1])).status).toBe(409);
    const load = () => prisma.event.findUniqueOrThrow({ where: { id: event.id }, include: { ticketTypes: true } });
    expect((await guestRegistration(await load(), people[1])).state).toBe("full");
    expect(await guestRegistration(await load(), people[0])).toMatchObject({ state: "open", ticketTypes: [{ left: 1 }] });
    const again = await start({ slug: event.slug, code: "TEAM" }, people[0]);
    expect(again).not.toBe(ref);

    // The hold runs out, someone else takes the place, then the first payment lands: refunded.
    await prisma.order.updateMany({ where: { reference: again }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const other = await start({ slug: event.slug, code: "TEAM" }, people[2]);
    expect((await confirmPayment(other, TOTAL)).ok).toBe(true);
    expect(await confirmPayment(again, TOTAL)).toMatchObject({ ok: false, reason: "sold-out" });
    await vi.waitFor(async () => expect((await order(again)).status).toBe("REFUNDED"));
    expect(await seats(type.id)).toEqual({ sold: 1, held: 0 });
  });

  it("counts people who are paying towards a code's limit", async () => {
    const { event } = await paidEvent({ maxUses: 1 });
    const ref = await start({ slug: event.slug, code: "TEAM" }, await makeUser());
    expect((await post({ slug: event.slug, code: "TEAM" }, await makeUser())).body.error).toContain("used up");
    await releaseOrder(ref);
    await start({ slug: event.slug, code: "TEAM" }, await makeUser());
  });

  it("lets one person pay with a personal invite", async () => {
    const { event } = await paidEvent({ access: "PRIVATE", linkMode: "PERSONAL" });
    const token = await invite(event.id, "PERSONAL");
    const ada = await makeUser();
    const ref = await start({ invite: token }, ada);
    expect((await post({ invite: token }, await makeUser())).body.error).toContain("Someone is paying");
    expect(await notPaidPath(ref)).toBe(`/invite/${token}?payment=failed`);
    await confirmPayment(ref, TOTAL);
    expect((await prisma.eventInvite.findFirstOrThrow()).status).toBe("USED");
    expect((await post({ invite: token }, await makeUser())).body.error).toContain("already been used");
  });

  it("lets many people pay with a shared link", async () => {
    const { event, type } = await paidEvent({ access: "PRIVATE" });
    const token = await invite(event.id, "SHARED");
    for (let i = 0; i < 2; i++) await confirmPayment(await start({ invite: token }, await makeUser()), TOTAL);
    expect(await seats(type.id)).toEqual({ sold: 2, held: 0 });
  });
});

describe("refunds", () => {
  async function paidGuest() {
    const made = await paidEvent();
    const ada = await makeUser();
    const ref = await start({ slug: made.event.slug, code: "TEAM" }, ada);
    await confirmPayment(ref, TOTAL);
    const page = (await paidPath(ref)).split("/").pop()!;
    return { ...made, ada, ref, page, reg: await prisma.registration.findFirstOrThrow() };
  }

  it("removing a guest who paid refunds them and ends their access", async () => {
    const { event, type, ref, page, reg, organizer } = await paidGuest();
    await removeGuest(event.id, reg.id);
    expect((await order(ref)).status).toBe("REFUNDED");
    expect(await registrationByToken(page)).toBeNull();
    expect(await seats(type.id)).toEqual({ sold: 0, held: 0 });
    expect((await balanceFor(organizer.id)).earnedKobo).toBe(0);
  });

  it("a guest can't be removed for a refund after the event", async () => {
    const { event, reg, ref } = await paidGuest();
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5), endsAt: new Date(Date.now() - 864e5) } });
    await expect(removeGuest(event.id, reg.id)).rejects.toThrow("has ended");
    expect((await order(ref)).status).toBe("PAID");
  });

  it("a new start time lets the guest ask for a refund, and approving it ends their access", async () => {
    const { event, ada, ref, page } = await paidGuest();
    await expect(askForRefund(ada, ref, "Busy")).rejects.toThrow("Refunds are only available");
    await prisma.event.update({ where: { id: event.id }, data: { majorChangeAt: new Date(Date.now() + 1000) } });
    await askForRefund(ada, ref, "Busy");
    await decideRefundAsk(await makeUser({ role: "ADMIN" }), (await order(ref)).id, true);
    expect((await order(ref)).status).toBe("REFUNDED");
    expect(await registrationByToken(page)).toBeNull();
  });

  it("cancelling the event refunds everyone once, with one email about it", async () => {
    const { event, organizer, ref, ada, page } = await paidGuest();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    sent.length = 0;
    await cancelEvent(event.id, organizer, "Speaker is ill");
    await vi.waitFor(async () => expect((await order(ref)).status).toBe("REFUNDED"), { timeout: 10_000 });
    await vi.waitFor(() => expect(sent.filter((m) => m.to === ada.email && m.subject.startsWith("Cancelled"))).toHaveLength(1));
    expect(await registrationByToken(page)).not.toBeNull(); // still there, to say it's cancelled
  });
});

describe("the organizer's price", () => {
  const input = (event: { startsAt: Date; endsAt: Date | null }, typeId: string, priceNaira: number) =>
    eventInput.parse({
      title: "Masterclass",
      description: "Learn something new",
      category: "CONFERENCE",
      venue: "",
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt!.toISOString(),
      access: "CODE",
      ticketTypes: [{ id: typeId, name: "Guest", priceNaira, quantity: 10 }],
    });

  it("can be changed until someone has a place, and can't be tiny or mixed with free", async () => {
    const { event, organizer, type } = await paidEvent();
    await updateEvent(event.id, organizer, input(event, type.id, 3000));
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: type.id } })).priceKobo).toBe(300_000);
    expect(() => input(event, type.id, 50)).toThrow("lowest price");
    expect(() => eventInput.parse({ ...input(event, type.id, 3000), ticketTypes: [{ name: "A", priceNaira: 0, quantity: 1 }, { name: "B", priceNaira: 500, quantity: 1 }] })).toThrow("every place");
    await start({ slug: event.slug, code: "TEAM" }, await makeUser());
    await expect(updateEvent(event.id, organizer, input(event, type.id, 5000))).rejects.toThrow("price can't change");
  });

  it("free events still register without an account, and becoming free needs the hosting fee", async () => {
    const free = await paidEvent({ priceKobo: 0 });
    const r = await post({ slug: free.event.slug, code: "TEAM", name: "Ada Obi", email: "ada@guest.test" }, null);
    expect(r.body.guestPath).toContain("/");
    const { event, organizer, type } = await paidEvent();
    await updateEvent(event.id, organizer, input(event, type.id, 0));
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe("UNPAID");
  });
});
