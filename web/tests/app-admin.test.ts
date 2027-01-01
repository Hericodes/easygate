import { beforeEach, expect, test, vi } from "vitest";
import { prisma } from "../src/lib/db";
import type { SessionUser } from "../src/lib/auth";
import { deletedEmail } from "../src/lib/deleted-account";
import { createOrder, fulfillOrder } from "../src/lib/tickets";
import { makeEvent, makeUser, resetDb } from "./helpers";

// The app's admin screens: the same lists as the website's admin pages, and only for admins.

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("../src/lib/auth")>()), getCurrentUser: async () => signedIn }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);

const lists = {
  overview: () => import("../src/app/api/admin/overview/route"),
  events: () => import("../src/app/api/admin/events/route"),
  organizers: () => import("../src/app/api/admin/organizers/route"),
  users: () => import("../src/app/api/admin/users/route"),
  orders: () => import("../src/app/api/admin/orders/route"),
  payouts: () => import("../src/app/api/admin/payouts/route"),
  support: () => import("../src/app/api/admin/support/route"),
  activity: () => import("../src/app/api/admin/activity/route"),
};
async function get(list: keyof typeof lists, query = "") {
  const { GET } = await lists[list]();
  const res = await GET(new Request(`http://site.test/api/admin/${list}${query}`));
  return { status: res.status, cache: res.headers.get("cache-control"), body: await res.json() };
}
const titles = (body: { events: { title: string }[] }) => body.events.map((e) => e.title);
const counts = (body: { tabs: { value: string; count: number }[] }) => Object.fromEntries(body.tabs.map((t) => [t.value, t.count]));

/** An event of this organizer with one kind of ticket. */
const event = (organizerId: string, title: string, data: object = {}, priceKobo = 100_000) =>
  prisma.event.create({
    data: {
      slug: `e-${Math.random().toString(36).slice(2, 10)}`, title, description: title, category: "PARTY", campus: "OOU", venue: "Hall",
      startsAt: new Date(Date.now() + 5 * DAY), status: "APPROVED", organizerId,
      ticketTypes: { create: { name: "Regular", priceKobo, quantity: 50 } },
      ...data,
    },
    include: { ticketTypes: true },
  });

async function buy(ticketTypeId: string, quantity = 1, user?: SessionUser) {
  const { order } = await createOrder({ user: user ?? (await makeUser()), ticketTypeId, quantity });
  await fulfillOrder(order.reference, order.amountKobo);
  return prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { tickets: true } });
}

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

test("only admins get any of it, and nothing is stored by a cache", async () => {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const admin = await makeUser({ role: "ADMIN" });
  for (const list of Object.keys(lists) as (keyof typeof lists)[]) {
    signedIn = null;
    expect((await get(list)).status, list).toBe(401);
    signedIn = organizer;
    expect((await get(list)).status, list).toBe(403);
    signedIn = admin;
    const { status, cache } = await get(list);
    expect([status, cache], list).toEqual([200, "private, no-store"]);
  }
});

test("overview: what's waiting, the numbers and the latest", async () => {
  signedIn = await makeUser({ role: "ADMIN" });
  const { ticketType, organizer } = await makeEvent();
  await event(organizer.id, "Second in line", { status: "PENDING", createdAt: ago(HOUR) });
  await event(organizer.id, "First in line", { status: "PENDING", createdAt: ago(DAY) });
  await event(organizer.id, "Over", { startsAt: ago(3 * DAY), endsAt: ago(2 * DAY) });
  const sale = await buy(ticketType.id, 2);
  await prisma.ticket.update({ where: { id: sale.tickets[0].id }, data: { checkedInAt: new Date() } });
  const asked = await buy(ticketType.id);
  await prisma.order.update({ where: { id: asked.id }, data: { refundAskStatus: "PENDING", refundAskReason: "Can't come", refundAskedAt: new Date() } });
  const stuck = await buy(ticketType.id);
  await prisma.order.update({ where: { id: stuck.id }, data: { status: "REFUND_PENDING" } });

  // Organizers needing an admin: one applied before open hosting, one asked to be verified, one is waiting for money.
  const applicant = await makeUser();
  await prisma.organizerApplication.create({ data: { userId: applicant.id, orgName: "Old Club", phone: "0803", eventTypes: "Parties" } });
  const asking = await makeUser({ role: "ORGANIZER", organizerVerified: false });
  await prisma.user.update({ where: { id: asking.id }, data: { verificationRequestedAt: new Date() } });
  const owed = await makeUser({ role: "ORGANIZER", organizerVerified: false });
  await prisma.payout.create({ data: { organizerId: owed.id, amountKobo: 200_000, kind: "WITHDRAWAL", status: "PENDING" } });
  await makeUser({ role: "ORGANIZER", organizerVerified: false });
  await prisma.supportRequest.create({ data: { name: "A", email: "a@test.local", topic: "OTHER", message: "Hello" } });
  const gone = await makeUser();
  await prisma.user.update({ where: { id: gone.id }, data: { email: deletedEmail(gone.id), name: "Deleted account" } });

  const { body } = await get("overview");
  expect(body.waiting).toEqual({ events: 2, organizers: 3, help: 1, refundRequests: 1, refundsToRetry: 1, payoutRequests: 1 });
  const people = await prisma.user.count();
  expect(body.stats).toEqual({ users: people - 1, newUsers: people - 1, organizers: 4, liveEvents: 1, tickets: 4, checkedIn: 1, revenueKobo: sale.amountKobo + asked.amountKobo });
  expect(titles(body)).toEqual(["First in line", "Second in line"]);
  expect(body.applications).toMatchObject([{ orgName: "Old Club", user: { name: applicant.name } }]);
  expect(body.payments.map((p: { id: string }) => p.id)).toEqual([asked.id, sale.id]);
});

test("events: tabs with counts, search, oldest waiting first", async () => {
  signedIn = await makeUser({ role: "ADMIN" });
  const organizer = await makeUser({ role: "ORGANIZER" });
  await event(organizer.id, "Waiting B", { status: "PENDING", createdAt: ago(HOUR) });
  await event(organizer.id, "Waiting A", { status: "PENDING", createdAt: ago(DAY) });
  await event(organizer.id, "Edited", { editedAt: new Date(), guestInfo: { create: { meetingUrl: "https://meet.test/secret" } } });
  await event(organizer.id, "Refused", { status: "REJECTED", reviewNote: "No venue" });
  await event(organizer.id, "Called off", { cancelledAt: new Date(), cancelReason: "Rain", editedAt: new Date() });
  const live = await event(organizer.id, "Pool Party", { startsAt: ago(3 * DAY), endsAt: ago(2 * DAY) });
  await prisma.ticketType.update({ where: { id: live.ticketTypes[0].id }, data: { sold: 7 } });

  const waiting = (await get("events")).body;
  expect([waiting.tab, titles(waiting)]).toEqual(["PENDING", ["Waiting A", "Waiting B"]]);
  expect(counts(waiting)).toEqual({ PENDING: 2, EDITED: 1, APPROVED: 2, REJECTED: 1, CANCELLED: 1, ALL: 6 });
  expect(waiting.events[0]).toMatchObject({ organizer: { name: organizer.name, email: organizer.email }, sold: 0, edited: false, ended: false });

  const edited = (await get("events", "?status=EDITED")).body;
  expect(titles(edited)).toEqual(["Edited"]);
  expect(JSON.stringify(edited)).not.toContain("meet.test");
  expect((await get("events", "?status=REJECTED")).body.events[0].reviewNote).toBe("No venue");
  expect((await get("events", "?status=CANCELLED")).body.events[0]).toMatchObject({ cancelled: true, cancelReason: "Rain" });
  const found = (await get("events", "?status=ALL&q=%20pool")).body;
  expect(found.events).toMatchObject([{ title: "Pool Party", sold: 7, ended: true, ticketTypes: [{ name: "Regular", priceKobo: 100_000, quantity: 50, sold: 7 }] }]);
  expect((await get("events", "?status=NOPE")).body.tab).toBe("PENDING");
});

test("organizers: those needing an admin come first, with what to check", async () => {
  signedIn = await makeUser({ role: "ADMIN" });
  const verified = await makeUser({ role: "ORGANIZER", name: "Verified" });
  const plain = await makeUser({ role: "ORGANIZER", name: "Plain", organizerVerified: false });
  const asked = await makeUser({ role: "ORGANIZER", name: "Asked", organizerVerified: false });
  await prisma.user.update({ where: { id: asked.id }, data: { verificationRequestedAt: new Date(), phone: "0801" } });
  await prisma.payoutAccount.create({ data: { userId: asked.id, bankCode: "058", bankName: "GTB", accountNumber: "0123456789", accountName: "ASKED CLUB" } });
  await prisma.payout.createMany({ data: [150_000, 50_000].map((amountKobo) => ({ organizerId: asked.id, amountKobo, kind: "WITHDRAWAL", status: "PENDING" })) });
  await prisma.organizerApplication.create({ data: { userId: asked.id, orgName: "Asked Club", phone: "0802", eventTypes: "Dinners", status: "APPROVED", reviewedAt: ago(DAY) } });
  await event(asked.id, "One");
  const staff = await makeUser({ role: "ADMIN", name: "Staff" });
  await prisma.organizerApplication.create({ data: { userId: staff.id, orgName: "Staff Club", phone: "0803", eventTypes: "Talks" } });

  const { body } = await get("organizers");
  expect(body.organizers.map((o: { name: string }) => o.name)).toEqual(["Asked", "Plain", "Verified"]);
  expect(body.organizers[0]).toMatchObject({
    id: asked.id, orgName: "Asked Club", phone: "0802", eventTypes: "Dinners", requestedKobo: 200_000, events: 1, verifiedAt: null,
    account: { bankName: "GTB", accountName: "ASKED CLUB" },
  });
  expect(body.organizers[1]).toMatchObject({ id: plain.id, orgName: "Plain", account: null, requestedKobo: 0 });
  expect(body.organizers[2].id).toBe(verified.id);
  expect(body.unverified).toBe(2);
  expect(body.applications).toMatchObject([{ orgName: "Staff Club", roleLabel: "Admin", user: { name: "Staff", role: "ADMIN" } }]);
  expect(body.checklist).toMatch(/bank account name/);
});

test("users: search, roles, and who may change what", async () => {
  const boss = await makeUser({ role: "SUPER_ADMIN", name: "Boss" });
  const admin = await makeUser({ role: "ADMIN", name: "Helper" });
  const student = await makeUser({ name: "Ada Obi" });
  await makeUser({ role: "ORGANIZER", name: "Club" });
  const gone = await makeUser();
  await prisma.user.update({ where: { id: gone.id }, data: { email: deletedEmail(gone.id), name: "Deleted account" } });
  const { ticketType } = await makeEvent();
  await buy(ticketType.id, 2, student);

  signedIn = boss;
  const all = (await get("users")).body;
  const roles = (body: { users: { name: string; roles: string[] | null }[] }) => Object.fromEntries(body.users.map((u) => [u.name, u.roles]));
  expect(all.users.some((u: { name: string }) => u.name === "Deleted account")).toBe(false);
  expect(roles(all)).toMatchObject({ Boss: null, Helper: ["ADMIN", "ORGANIZER", "STUDENT"], "Ada Obi": ["STUDENT", "ORGANIZER", "ADMIN"] });
  expect(all.superAdmin).toBe(true);

  signedIn = admin;
  const mine = (await get("users")).body;
  expect(roles(mine)).toMatchObject({ Boss: null, Helper: null, "Ada Obi": ["STUDENT", "ORGANIZER"], Club: ["STUDENT", "ORGANIZER"] });
  expect(mine.users.find((u: { name: string }) => u.name === "Helper").you).toBe(true);
  expect((await get("users", "?role=ADMIN")).body.users.map((u: { name: string }) => u.name).sort()).toEqual(["Boss", "Helper"]);
  const [ada] = (await get("users", "?q=ada")).body.users;
  expect(ada).toMatchObject({ email: student.email, tickets: 2, events: 0, role: "STUDENT" });
  expect(Object.keys(ada)).not.toContain("passwordHash");
});

test("orders: refund requests most urgent first, search, and refunds to try again", async () => {
  signedIn = await makeUser({ role: "ADMIN" });
  const organizer = await makeUser({ role: "ORGANIZER" });
  const later = await event(organizer.id, "Later", { startsAt: new Date(Date.now() + 9 * DAY) });
  const sooner = await event(organizer.id, "Sooner", { startsAt: new Date(Date.now() + 2 * DAY) });
  const ask = async (ticketTypeId: string, reason: string) => {
    const order = await buy(ticketTypeId);
    return prisma.order.update({ where: { id: order.id }, data: { refundAskStatus: "PENDING", refundAskReason: reason, refundAskedAt: new Date() } });
  };
  await ask(later.ticketTypes[0].id, "Travelling");
  await ask(sooner.ticketTypes[0].id, "Sick");
  const used = await buy(later.ticketTypes[0].id, 3);
  await prisma.ticket.update({ where: { id: used.tickets[0].id }, data: { checkedInAt: new Date() } });
  const stuck = await buy(later.ticketTypes[0].id);
  await prisma.order.update({ where: { id: stuck.id }, data: { status: "REFUND_PENDING", refundReason: "Paid twice" } });

  const asked = (await get("orders", "?status=ASKED")).body;
  expect(asked.orders.map((o: { event: { title: string }; ask: { reason: string } }) => [o.event.title, o.ask.reason])).toEqual([["Sooner", "Sick"], ["Later", "Travelling"]]);
  expect(asked.tabs[0]).toEqual({ value: "ASKED", label: "Refund requests", count: 2 });
  expect((await get("orders")).body.orders).toHaveLength(4);

  const [found] = (await get("orders", `?q=${used.reference.toLowerCase()}`)).body.orders;
  expect(found).toMatchObject({ id: used.id, quantity: 3, tickets: 3, checkedIn: 1, ask: null, refundStuck: false, ticketType: "Regular", refundReason: null });
  expect((await get("orders", "?status=REFUND_PENDING")).body.orders).toMatchObject([{ id: stuck.id, refundStuck: true, refundReason: "Paid twice" }]);
  await prisma.order.update({ where: { id: stuck.id }, data: { refundRequestedAt: new Date() } });
  expect((await get("orders", "?status=REFUND_PENDING")).body.orders[0].refundStuck).toBe(false);
});

test("payouts: requests oldest first with every warning, and what each organizer is owed", async () => {
  signedIn = await makeUser({ role: "ADMIN" });
  const account = (userId: string, accountNumber: string) => prisma.payoutAccount.create({ data: { userId, bankCode: "058", bankName: "GTB", accountNumber, accountName: "CLUB" } });
  const request = (organizerId: string, amountKobo: number, hours: number, note: string | null = null) =>
    prisma.payout.create({ data: { organizerId, amountKobo, kind: "WITHDRAWAL", status: "PENDING", note, createdAt: ago(hours * HOUR) } });

  // Verified, a settled bank account, and money from an event that's over.
  const good = await makeUser({ role: "ORGANIZER", name: "Good" });
  const over = await event(good.id, "Over");
  const sale = await buy(over.ticketTypes[0].id, 5);
  await prisma.event.update({ where: { id: over.id }, data: { startsAt: ago(3 * DAY), endsAt: ago(2 * DAY) } });
  await account(good.id, "0123456789");
  await prisma.$executeRaw`UPDATE "PayoutAccount" SET "updatedAt" = ${ago(5 * DAY)} WHERE "userId" = ${good.id}`;
  await request(good.id, 100_000, 50, "To GTB ••••6789 (CLUB)");
  // Not verified, a new account that isn't the one shown when they asked, and only an upcoming event.
  const risky = await makeUser({ role: "ORGANIZER", name: "Risky", organizerVerified: false });
  const coming = await event(risky.id, "Coming");
  await buy(coming.ticketTypes[0].id, 2);
  await account(risky.id, "9999999999");
  await request(risky.id, 50_000, 3, "To GTB ••••1111 (CLUB)");
  const bare = await makeUser({ role: "ORGANIZER", name: "Bare" });
  await request(bare.id, 20_000, 1);
  await prisma.payout.create({ data: { organizerId: good.id, amountKobo: 30_000, kind: "WITHDRAWAL", status: "SUCCESS", reference: "TRF9", completedAt: ago(DAY) } });
  await prisma.payout.create({ data: { organizerId: good.id, amountKobo: 10_000, kind: "WITHDRAWAL", status: "FAILED", failureReason: "Wrong name" } });
  await prisma.eventActivation.create({ data: { eventId: over.id, userId: good.id, reference: "act1", amountKobo: 50_000, status: "PAID", paidAt: new Date() } });

  const { body } = await get("payouts");
  const flags = body.requests.map((r: Record<string, unknown> & { organizer: { name: string; verified: boolean } }) => [r.organizer.name, r.organizer.verified, r.late, r.accountChanged, r.accountNew, r.early]);
  expect(flags).toEqual([
    ["Good", true, true, false, false, false],
    ["Risky", false, false, true, true, true],
    ["Bare", true, false, false, false, false],
  ]);
  expect(body.requests[0].account).toMatchObject({ bankName: "GTB", accountNumber: "0123456789", accountName: "CLUB" });
  expect(body.requests[2].account).toBeNull();
  expect(body.recent.map((p: { status: string; reference: string | null; failureReason: string | null }) => [p.status, p.reference, p.failureReason])).toEqual([["FAILED", null, "Wrong name"], ["SUCCESS", "TRF9", null]]);

  const row = body.organizers.find((o: { name: string }) => o.name === "Good");
  expect(row).toMatchObject({ verified: true, earnedKobo: 500_000, paidOutKobo: 130_000, balanceKobo: 370_000, availableKobo: 370_000 });
  expect(body.stats).toMatchObject({ pendingKobo: 170_000, eventFeesKobo: 50_000, eventFees: 1 });
  expect(body.stats.serviceFeesKobo).toBeGreaterThanOrEqual(sale.feeKobo);
  expect(body.rules).toMatchObject({ earlyPercent: 70, promiseHours: 48, feePercent: 7 });
});

test("help requests and the activity log", async () => {
  const admin = await makeUser({ role: "ADMIN", name: "Sade" });
  signedIn = admin;
  const ask = (message: string, data: object) => prisma.supportRequest.create({ data: { name: "A", email: "a@test.local", topic: "PAYMENT", message, ...data } });
  await ask("Newer", { createdAt: ago(HOUR) });
  await ask("Older", { createdAt: ago(DAY), reference: "EG-1" });
  await ask("Sorted", { status: "CLOSED", closedAt: new Date() });
  const help = (await get("support")).body;
  expect(help.requests.map((r: { message: string }) => r.message)).toEqual(["Older", "Newer"]);
  expect(help.requests[0]).toMatchObject({ topic: "I paid but have no ticket", reference: "EG-1", status: "OPEN" });
  expect((await get("support", "?status=CLOSED")).body.requests).toMatchObject([{ message: "Sorted" }]);

  await prisma.auditLog.createMany({
    data: [
      { action: "EVENT_APPROVED", targetType: "EVENT", targetId: "e", summary: "Approved Pool Party", actorId: admin.id, createdAt: ago(HOUR) },
      { action: "CRON", targetType: "ORDER", targetId: "o", summary: "Refunded ₦500", createdAt: ago(DAY) },
    ],
  });
  const all = (await get("activity")).body;
  expect(all.entries).toMatchObject([{ summary: "Approved Pool Party", actor: { name: "Sade", email: admin.email } }, { summary: "Refunded ₦500", actor: null }]);
  expect((await get("activity", "?kind=ORDER")).body.entries).toHaveLength(1);
  expect((await get("activity", "?q=sade")).body.entries).toMatchObject([{ summary: "Approved Pool Party" }]);
});
