import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { transferTicket } from "@/lib/transfer";
import type { SessionUser } from "@/lib/auth";
import { DELETED_NAME, isDeletedEmail } from "@/lib/deleted-account";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
  clearSessionCookie: vi.fn(async () => {}),
}));
const sent: { to: string; subject: string }[] = [];
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(async (m: { to: string; subject: string }) => {
    sent.push(m);
    return true;
  }),
}));

const api = await import("@/app/api/account/delete/route");
const codeApi = await import("@/app/api/account/delete/code/route");
const call = async (r: Promise<Response>) => {
  const res = await r;
  return { status: res.status, body: await res.json() };
};
const remove = (body: object) => call(api.POST(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) })));
const check = async () => (await call(api.GET())).body as { method: string; blockers: { text: string }[]; warnings: string[] };
const row = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

const PASSWORD = "correct horse";
async function withPassword(over: Parameters<typeof makeUser>[0] = {}) {
  const user = await makeUser(over);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4), phone: "08031234567", bio: "Hi", googleId: `g-${user.id}` } });
  return user;
}
/** A paid order, old enough that no payment is "still on its way". */
async function buy(user: SessionUser, ticketTypeId: string) {
  const { order } = await createOrder({ user, ticketTypeId, quantity: 1 });
  await fulfillOrder(order.reference);
  await prisma.order.update({ where: { id: order.id }, data: { createdAt: new Date(Date.now() - 2 * 3600e3) } });
  return order;
}
const endEvent = (id: string) => prisma.event.update({ where: { id }, data: { startsAt: new Date(Date.now() - 72 * 3600e3), endsAt: new Date(Date.now() - 48 * 3600e3) } });

beforeEach(async () => {
  await resetDb();
  signedIn = null;
  sent.length = 0;
});

describe("deleting an account", () => {
  it("needs a login and the right password, and stops guessing", async () => {
    expect((await remove({ password: PASSWORD })).status).toBe(401);
    signedIn = await withPassword();
    expect((await remove({})).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await remove({ password: "wrong" })).status).toBe(400);
    expect((await remove({ password: PASSWORD })).status).toBe(429);
    expect((await row(signedIn.id)).email).toBe(signedIn.email);
  });

  it("removes everything personal and keeps the payment", async () => {
    const { event, ticketType, organizer } = await makeEvent();
    const user = (signedIn = await withPassword({ name: "Ada Obi" }));
    const order = await buy(user, ticketType.id);
    const friend = await makeUser({ name: "Friend" });
    const other = await buy(friend, ticketType.id);
    const gift = await prisma.ticket.findFirstOrThrow({ where: { orderId: other.id } });
    await transferTicket(friend, gift.code, user.email);
    await endEvent(event.id);
    await prisma.follow.create({ data: { followerId: user.id, organizerId: organizer.id } });
    await prisma.savedEvent.create({ data: { userId: user.id, eventId: event.id } });
    await prisma.supportRequest.create({ data: { name: user.name, email: user.email, topic: "OTHER", message: "Hello", userId: user.id } });
    await prisma.image.create({ data: { kind: "AVATAR", mimeType: "image/png", size: 1, data: Buffer.from([1]), uploaderId: user.id } });
    await prisma.auditLog.create({
      data: { action: "ROLE_CHANGED", targetType: "USER", targetId: user.id, summary: `Changed Ada Obi (${user.email}) from Student to Organizer`, detail: { who: "ada obi" } },
    });
    await prisma.auditLog.create({ data: { action: "X", targetType: "USER", targetId: friend.id, summary: "Somebody else, Ada Obi" } });
    const reg = (email: string, n: string) => ({
      name: "Ada Obi", email, phone: "0803", tokenHash: n, eventId: event.id, ticketTypeId: ticketType.id,
    });
    await prisma.registration.create({ data: { ...reg(user.email, "a") } });
    await prisma.registration.create({ data: { ...reg("ada-work@test.local", "b"), userId: user.id } });
    await prisma.registration.create({ data: { ...reg("stranger@test.local", "c"), name: "Stranger" } });

    expect(await check()).toMatchObject({ method: "password", blockers: [], warnings: [] });
    expect((await remove({ password: PASSWORD })).status).toBe(200);

    const after = await row(user.id);
    expect(after).toMatchObject({ name: DELETED_NAME, phone: null, bio: null, passwordHash: null, googleId: null, avatarUrl: null, emailVerifiedAt: null, sessionVersion: 1 });
    expect(isDeletedEmail(after.email)).toBe(true);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "PAID", userId: user.id });
    expect(await prisma.follow.count()).toBe(0);
    expect(await prisma.savedEvent.count()).toBe(0);
    expect(await prisma.supportRequest.findFirstOrThrow()).toMatchObject({ name: DELETED_NAME, userId: null, message: "Hello" });
    const regs = await prisma.registration.findMany({ orderBy: { tokenHash: "asc" } });
    expect(regs.map((r) => r.name)).toEqual([DELETED_NAME, DELETED_NAME, "Stranger"]);
    await vi.waitFor(async () => expect(await prisma.image.count()).toBe(0));

    // Nothing about this person is left in the activity log entries about them.
    const logs = await prisma.auditLog.findMany({ where: { targetId: { not: friend.id } } });
    expect(logs.length).toBeGreaterThan(2);
    expect(JSON.stringify(logs).toLowerCase()).not.toContain("ada obi");
    expect(JSON.stringify(logs)).not.toContain(user.email);
    await vi.waitFor(() => expect(sent.filter((m) => m.to === user.email && /is deleted/.test(m.subject))).toHaveLength(1));

    // The address is free for a new account, and deleting twice does nothing.
    await prisma.user.create({ data: { name: "Ada again", email: user.email } });
    expect((await remove({ password: PASSWORD })).status).not.toBe(200);
  });

  it("uses an emailed code for accounts without a password, once", async () => {
    signedIn = await makeUser();
    const other = await makeUser();
    expect((await check()).method).toBe("code");
    expect((await remove({ code: "123456" })).status).toBe(400);
    expect((await call(codeApi.POST())).status).toBe(200);
    expect(sent[0].to).toBe(signedIn.email);
    const code = sent[0].subject.slice(0, 6);

    const me = signedIn;
    signedIn = other;
    expect((await remove({ code })).status).toBe(400); // someone else's code
    signedIn = me;
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await remove({ code })).status).toBe(400); // too late
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() + 60_000) } });
    expect((await remove({ code })).status).toBe(200);
    expect((await row(me.id)).name).toBe(DELETED_NAME);
    expect((await row(other.id)).name).toBe(other.name);
  });

  it("waits for a payment or refund in progress, and warns about tickets", async () => {
    const { ticketType } = await makeEvent();
    const user = (signedIn = await withPassword());
    const { order } = await createOrder({ user, ticketTypeId: ticketType.id, quantity: 1 });
    expect((await check()).blockers[0].text).toMatch(/payment in the last hour/);
    expect((await remove({ password: PASSWORD })).status).toBe(409);

    await fulfillOrder(order.reference);
    const paid = await check();
    expect(paid.blockers).toEqual([]);
    expect(paid.warnings[0]).toMatch(/1 ticket/);

    await prisma.order.update({ where: { id: order.id }, data: { refundAskStatus: "PENDING" } });
    expect((await check()).blockers[0].text).toMatch(/1 refund in progress/);
    expect((await remove({ password: PASSWORD })).status).toBe(409);
    expect((await row(user.id)).email).toBe(user.email);
  });

  it("makes organizers finish their events and withdraw first", async () => {
    const { event, ticketType, organizer } = await makeEvent();
    await prisma.user.update({ where: { id: organizer.id }, data: { passwordHash: await bcrypt.hash(PASSWORD, 4) } });
    signedIn = organizer;
    await buy(await makeUser(), ticketType.id);
    const texts = async () => (await check()).blockers.map((b) => b.text).join(" ");
    expect(await texts()).toMatch(/1 event that hasn't ended.*in earnings/);
    await endEvent(event.id);
    expect(await texts()).not.toMatch(/ended/);
    expect(await texts()).toMatch(/2,000 in earnings/);

    const payout = await prisma.payout.create({
      data: { organizerId: organizer.id, amountKobo: 200_000, kind: "WITHDRAWAL", status: "PENDING", note: "To GTBank ••••6789 (ORGANIZER (NG) LTD)" },
    });
    expect(await texts()).toMatch(/withdrawal of .*hasn't been paid/);
    await prisma.payout.update({ where: { id: payout.id }, data: { status: "SUCCESS" } });
    await prisma.payoutAccount.create({ data: { userId: organizer.id, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789", accountName: "ORGANIZER (NG) LTD" } });
    const draft = await prisma.event.create({
      data: { slug: "draft", title: "Draft", description: "d", category: "PARTY", campus: "OOU", venue: "Hall", startsAt: new Date(Date.now() + 864e5), status: "REJECTED", organizerId: organizer.id },
    });
    expect(await texts()).toBe("");
    expect((await remove({ password: PASSWORD })).status).toBe(200);

    expect(await prisma.payoutAccount.count()).toBe(0);
    expect(await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } })).toMatchObject({ amountKobo: 200_000, note: "To GTBank ••••6789" });
    expect((await prisma.event.findUniqueOrThrow({ where: { id: draft.id } })).cancelledAt).not.toBeNull();
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).cancelledAt).toBeNull();
    expect((await row(organizer.id)).role).toBe("STUDENT");
  });

  it("doesn't delete admins", async () => {
    signedIn = await withPassword({ role: "ADMIN" });
    expect((await remove({ password: PASSWORD })).status).toBe(409);
  });

  it("never emails a deleted account", async () => {
    const { sendEmails } = await vi.importActual<typeof import("@/lib/email")>("@/lib/email");
    const mail = (to: string) => ({ to, subject: "s", html: "h", text: "t" });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const results = await sendEmails([mail("deleted-1@deleted.invalid"), mail("a@test.local")]);
    expect(results).toHaveLength(2);
    expect(log.mock.calls.flat().join(" ")).toContain("a@test.local");
    expect(log.mock.calls.flat().join(" ")).not.toContain("deleted.invalid");
    log.mockRestore();
  });
});
