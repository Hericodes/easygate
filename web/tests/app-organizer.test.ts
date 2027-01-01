import { beforeEach, expect, test, vi } from "vitest";
import { prisma } from "../src/lib/db";
import type { SessionUser } from "../src/lib/auth";
import { confirmActivation, failActivation, startActivation } from "../src/lib/activation";
import { createOrder, fulfillOrder, refundOrder } from "../src/lib/tickets";
import { makeEvent, makeUser, resetDb } from "./helpers";

// The app's organizer screens: the same numbers as the website's pages, and only for the event's own people.

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("../src/lib/auth")>()), getCurrentUser: async () => signedIn }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

const DAY = 864e5;
type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
/** Calls an API route: its module, the path's parameters, and the body or query. */
async function call(mod: Promise<Record<string, unknown>>, params: object = {}, { method = "GET", body, query = "" }: { method?: string; body?: unknown; query?: string } = {}) {
  const handler = (await mod)[method] as Handler;
  const req = new Request(`http://site.test/x${query}`, { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
  const res = await handler(req, { params: Promise.resolve(params as never) });
  return { status: res.status, body: await res.json() };
}
const dashboard = () => call(import("../src/app/api/organizer/dashboard/route"));
const overview = (id: string) => call(import("../src/app/api/organizer/events/[id]/overview/route"), { id });
const attendees = (id: string) => call(import("../src/app/api/organizer/events/[id]/attendees/route"), { id });
const links = (id: string, opts?: Parameters<typeof call>[2]) => call(import("../src/app/api/organizer/events/[id]/links/route"), { id }, opts);
const oneEvent = (id: string) => call(import("../src/app/api/organizer/events/[id]/route"), { id });
const preview = (id: string) => call(import("../src/app/api/organizer/events/[id]/guest-preview/route"), { id });
const materials = (id: string) => call(import("../src/app/api/organizer/events/[id]/materials/route"), { id });
const fee = (reference: string) => call(import("../src/app/api/organizer/fees/[reference]/route"), { reference });
const earnings = () => call(import("../src/app/api/organizer/withdrawals/route"));

async function buy(ticketTypeId: string, quantity = 1, user?: SessionUser, source?: string) {
  const { order } = await createOrder({ user: user ?? (await makeUser()), ticketTypeId, quantity });
  await fulfillOrder(order.reference, order.amountKobo);
  if (source) await prisma.order.update({ where: { id: order.id }, data: { source } });
  return prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { tickets: true } });
}

/** Another event of the same organizer. */
const another = (organizerId: string, data: object, ticket: { priceKobo?: number; quantity?: number } = {}) =>
  prisma.event.create({
    data: {
      slug: `more-${Math.random().toString(36).slice(2, 9)}`,
      title: "Another",
      description: "Another event",
      category: "PARTY",
      campus: "OOU",
      venue: "Hall",
      startsAt: new Date(Date.now() + 3 * DAY),
      endsAt: new Date(Date.now() + 3 * DAY + 3600e3),
      status: "APPROVED",
      organizerId,
      ticketTypes: { create: { name: "Regular", priceKobo: ticket.priceKobo ?? 0, quantity: ticket.quantity ?? 20 } },
      ...data,
    },
    include: { ticketTypes: true },
  });

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

test("dashboard: events by stage with their sales, the week and the money", async () => {
  expect((await dashboard()).status).toBe(401);
  signedIn = await makeUser();
  expect((await dashboard()).status).toBe(403);

  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 100_000, quantity: 10 });
  const sooner = await another(organizer.id, { title: "Sooner" });
  await another(organizer.id, { title: "To pay", status: "UNPAID" });
  await another(organizer.id, { title: "Rejected", status: "REJECTED", reviewNote: "Blurry flyer" });
  await another(organizer.id, { title: "Over", startsAt: new Date(Date.now() - 2 * DAY), endsAt: new Date(Date.now() - DAY) });
  await another(organizer.id, { title: "Called off", cancelledAt: new Date() });
  await another((await makeUser({ role: "ORGANIZER" })).id, { title: "Somebody else's" });
  const old = await buy(ticketType.id, 3);
  await prisma.order.update({ where: { id: old.id }, data: { paidAt: new Date(Date.now() - 9 * DAY) } });
  await buy(ticketType.id, 2);

  signedIn = organizer;
  const { body } = await dashboard();
  expect(body.verification).toBeNull();
  expect(body.upcoming.map((e: { title: string }) => e.title)).toEqual(["Sooner", event.title]);
  expect(body.review.map((e: { title: string }) => e.title).sort()).toEqual(["Rejected", "To pay"]);
  expect(body.past.map((e: { title: string }) => e.title).sort()).toEqual(["Called off", "Over"]);
  // Buyers paid the 7% service fee on top; the organizer's share is the full ticket price.
  expect(body.upcoming[1]).toMatchObject({ id: event.id, sold: 5, capacity: 10, earnedKobo: 500_000, soldThisWeek: 2, hostingFeeKobo: 0 });
  expect(body.upcoming[0]).toMatchObject({ id: sooner.id, sold: 0, earnedKobo: 0 });
  expect(body.review.find((e: { title: string }) => e.title === "To pay").hostingFeeKobo).toBe(50_000);
  expect(body.review.find((e: { title: string }) => e.title === "Rejected").reviewNote).toBe("Blurry flyer");
  expect(body.week).toEqual({ tickets: 2, earnedKobo: 200_000 });
  expect(body.balance).toMatchObject({ earnedKobo: 500_000, availableKobo: 350_000, lockedKobo: 150_000 });
  expect(body.canWithdraw).toBe(true);
});

test("dashboard: an organizer who isn't verified sees what's left to do", async () => {
  const org = await makeUser({ role: "ORGANIZER", organizerVerified: false });
  signedIn = org;
  expect((await dashboard()).body).toMatchObject({ verification: { requested: false, hasBankAccount: false }, upcoming: [], canWithdraw: false });
  await prisma.payoutAccount.create({ data: { userId: org.id, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789", accountName: "ORG" } });
  await prisma.user.update({ where: { id: org.id }, data: { verificationRequestedAt: new Date() } });
  expect((await dashboard()).body.verification).toEqual({ requested: true, hasBankAccount: true });
  expect((await earnings()).body.verification).toEqual({ requested: true, hasBankAccount: true });
});

test("one event: sales, checked in, refunds, tools in use and the daily chart", async () => {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000, quantity: 10 });
  const first = await buy(ticketType.id, 2, undefined, "insta1");
  await buy(ticketType.id, 1);
  const gone = await buy(ticketType.id, 1);
  await refundOrder(gone.id, "Asked");
  await prisma.ticket.update({ where: { id: first.tickets[0].id }, data: { checkedInAt: new Date() } });
  await prisma.trackingLink.create({ data: { eventId: event.id, label: "Insta", code: "insta1" } });
  await prisma.promoCode.create({ data: { eventId: event.id, code: "EARLY", percentOff: 10 } });
  await prisma.promoCode.create({ data: { eventId: event.id, code: "OLD", percentOff: 10, endsAt: new Date(Date.now() - DAY) } });

  // Only its organizer and admins.
  expect((await overview(event.id)).status).toBe(401);
  signedIn = await makeUser({ role: "ORGANIZER" });
  expect((await overview(event.id)).status).toBe(403);
  expect((await attendees(event.id)).status).toBe(403);
  signedIn = await makeUser({ role: "ADMIN" });
  expect((await overview(event.id)).status).toBe(200);

  signedIn = organizer;
  const { body } = await overview(event.id);
  expect(body.event).toMatchObject({ id: event.id, title: event.title, status: "APPROVED", access: "PUBLIC" });
  expect(body.event.ticketTypes).toEqual([{ id: ticketType.id, name: "Regular", priceKobo: 200_000, buyerPriceKobo: 214_000, quantity: 10, sold: 3, held: 0 }]);
  expect(body).toMatchObject({
    ended: false, liveAfterFee: true, feeDueKobo: 0, hasPaidTickets: true, tickets: 3, checkedIn: 1, paidOrders: 2, grossKobo: 642_000, earningsKobo: 600_000,
    refunds: 1, staff: 0, links: 1, fromLinks: 2, activePromoCodes: 1, guests: 0, materials: 0,
  });
  expect(body.days).toHaveLength(1);
  expect(body.days[0]).toMatchObject({ tickets: 3, revenueKobo: 600_000 });

  const list = (await attendees(event.id)).body;
  expect(list).toMatchObject({ event: { title: event.title }, valid: 3, checkedIn: 1 });
  expect(list.tickets).toHaveLength(4);
  expect(list.tickets.filter((t: { voided: boolean }) => t.voided)).toHaveLength(1);
  expect(list.tickets.find((t: { code: string }) => t.code === first.tickets[0].code)).toMatchObject({ checkedIn: true, ticketType: "Regular" });
});

test("share links: clicks, tickets, and earnings without the service fee", async () => {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 100_000 });
  signedIn = organizer;
  const made = await links(event.id, { method: "POST", body: { label: "Instagram bio" } });
  expect(made.body.link).toMatchObject({ label: "Instagram bio", clicks: 0, tickets: 0, revenueKobo: 0 });
  expect(made.body.link.url).toMatch(new RegExp(`/go/${made.body.link.code}$`));
  await buy(ticketType.id, 2, undefined, made.body.link.code);
  await buy(ticketType.id, 1);
  const list = (await links(event.id)).body.links;
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ label: "Instagram bio", url: made.body.link.url, orders: 1, tickets: 2, revenueKobo: 200_000 });
});

test("a share link carries its code to the event, so a phone that opens it in the app can send it with the order", async () => {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 100_000 });
  signedIn = organizer;
  const { code } = (await links(event.id, { method: "POST", body: { label: "WhatsApp" } })).body.link;
  const { GET } = await import("../src/app/go/[code]/route");
  const visit = (agent: string) => GET(new Request(`http://site.test/go/${code}`, { headers: { "user-agent": agent } }), { params: Promise.resolve({ code }) });
  expect((await visit("Mozilla/5.0 (Linux; Android 14)")).headers.get("location")).toBe(`http://site.test/events/${event.slug}?ref=${code}`);
  await visit("WhatsApp/2.23"); // fetching a preview isn't a click
  const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1, ref: code });
  await fulfillOrder(order.reference, order.amountKobo);
  expect((await links(event.id)).body.links[0]).toMatchObject({ clicks: 1, orders: 1, tickets: 1 });
});

test("editing: what the form needs to know about fees, guests and the meeting link", async () => {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 0, quantity: 40 });
  await prisma.event.update({ where: { id: event.id }, data: { access: "PRIVATE", linkMode: "SHARED", status: "UNPAID", venue: "Online" } });
  await prisma.eventGuestInfo.create({ data: { eventId: event.id, meetingUrl: "https://meet.example.com/abc" } });
  await prisma.registration.create({ data: { id: "r1", eventId: event.id, ticketTypeId: ticketType.id, name: "Ada", email: "ada@x.test", tokenHash: "h1" } });
  signedIn = await makeUser({ role: "ORGANIZER" });
  expect((await oneEvent(event.id)).status).toBe(403); // the meeting link stays with the event's own people
  signedIn = organizer;
  expect((await oneEvent(event.id)).body.edit).toEqual({
    locked: null, autoApprove: true, noFee: false, feeExempt: false, feePaidKobo: 0, meetingUrl: "https://meet.example.com/abc", guests: 1,
  });
  const activation = await startActivation(await prisma.event.findUniqueOrThrow({ where: { id: event.id } }), organizer.id);
  await confirmActivation(activation.reference, activation.amountKobo);
  expect((await oneEvent(event.id)).body.edit).toMatchObject({ feeExempt: true, feePaidKobo: 10_000 });
  await prisma.event.update({ where: { id: event.id }, data: { cancelledAt: new Date() } });
  expect((await oneEvent(event.id)).body.edit.locked).toBe("cancelled");
});

test("guest page preview: what guests see now, with later things still locked", async () => {
  const { event, organizer } = await makeEvent({ priceKobo: 0 });
  signedIn = organizer;
  expect((await preview(event.id)).status).toBe(400); // public events have no guest page
  await prisma.event.update({ where: { id: event.id }, data: { access: "CODE", venue: "Online" } });
  await prisma.eventGuestInfo.create({ data: { eventId: event.id, meetingUrl: "https://meet.example.com/abc" } });
  await prisma.eventMaterial.create({ data: { eventId: event.id, kind: "NOTE", title: "Dress code", text: "All white", position: 0 } });
  await prisma.eventMaterial.create({ data: { eventId: event.id, kind: "LINK", title: "Recording", url: "https://x.test/secret", release: "AFTER_END", position: 1 } });
  const { status, body } = await preview(event.id);
  expect(status).toBe(200);
  expect(body).toMatchObject({ state: "upcoming", meetingUrl: "https://meet.example.com/abc", organizer: { name: organizer.name }, guest: { email: organizer.email } });
  expect(body.calendarUrl).toContain("calendar.google.com");
  expect(body.materials[0]).toMatchObject({ title: "Dress code", released: true, text: "All white" });
  expect(body.materials[1]).toMatchObject({ title: "Recording", released: false, opens: "Available after the event" });
  expect(JSON.stringify(body.materials)).not.toContain("secret");
  expect((await materials(event.id)).body).toMatchObject({ filesEnabled: false, maxBytes: 25 * 1024 * 1024 });
  signedIn = await makeUser();
  expect((await preview(event.id)).status).toBe(403);
});

test("a hosting fee payment: only the payer follows it, from waiting to paid or failed", async () => {
  const { event, organizer } = await makeEvent({ priceKobo: 0 });
  await prisma.event.update({ where: { id: event.id }, data: { status: "UNPAID" } });
  const unpaid = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
  const first = await startActivation(unpaid, organizer.id);
  expect((await fee(first.reference)).status).toBe(401);
  signedIn = await makeUser({ role: "ORGANIZER" });
  expect((await fee(first.reference)).status).toBe(404);
  signedIn = organizer;
  expect((await fee(first.reference)).body.fee).toEqual({
    reference: first.reference, status: "PENDING", amountKobo: 50_000, event: { id: event.id, title: event.title, status: "UNPAID", access: "PUBLIC" },
  });
  await failActivation(first.reference);
  expect((await fee(first.reference)).body.fee.status).toBe("FAILED");
  const second = await startActivation(unpaid, organizer.id);
  await confirmActivation(second.reference, second.amountKobo);
  expect((await fee(second.reference)).body.fee).toMatchObject({ status: "PAID", event: { status: "APPROVED" } });
});

test("earnings by event, newest first", async () => {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 100_000 });
  const past = await another(organizer.id, { title: "Last month", startsAt: new Date(Date.now() - 20 * DAY), endsAt: new Date(Date.now() - 19 * DAY) }, { priceKobo: 50_000 });
  await buy(ticketType.id, 2);
  await prisma.order.create({
    data: { reference: "EG-OLD", quantity: 4, amountKobo: 214_000, feeKobo: 14_000, status: "PAID", paidAt: new Date(Date.now() - 21 * DAY), userId: (await makeUser()).id, eventId: past.id, ticketTypeId: past.ticketTypes[0].id },
  });
  signedIn = organizer;
  const { body } = await earnings();
  expect(body.verification).toBeNull();
  expect(body.byEvent).toMatchObject([
    { id: event.id, tickets: 2, earnedKobo: 200_000, ended: false },
    { id: past.id, title: "Last month", tickets: 4, earnedKobo: 200_000, ended: true },
  ]);
});

test("the event form's campuses", async () => {
  const { status, body } = await call(import("../src/app/api/campuses/route"));
  expect(status).toBe(200);
  expect(body.campuses).toContainEqual({ code: "OOU", name: "Olabisi Onabanjo University" });
  expect(body.campuses.map((c: { code: string }) => c.code)).toContain(body.default);
});
