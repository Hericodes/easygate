import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { balanceFor } from "@/lib/payouts";
import { accountIsNew, MIN_WITHDRAWAL_KOBO, requestWithdrawal, settleWithdrawal } from "@/lib/withdrawals";
import { getNotifications } from "@/lib/notifications";
import type { SessionUser } from "@/lib/auth";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));
const { GET: earningsApi } = await import("@/app/api/organizer/withdrawals/route");
const { GET: notificationsApi } = await import("@/app/api/notifications/route");

beforeEach(resetDb);

/**
 * An organizer with `tickets` N2,000 tickets sold, a bank account saved a while ago, the event ended or not,
 * and verified by an admin or not.
 */
async function organizerWithSales({ tickets = 3, ended = true, accountAgeHours = 48, verified = true } = {}) {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
  if (!verified) {
    await prisma.user.update({ where: { id: organizer.id }, data: { organizerVerifiedAt: null } });
    organizer.organizerVerifiedAt = null;
  }
  const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: tickets });
  await fulfillOrder(order.reference, order.amountKobo);
  if (ended) await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5), endsAt: null } });
  await prisma.payoutAccount.create({
    data: {
      userId: organizer.id,
      bankCode: "058",
      bankName: "GTBank",
      accountNumber: "0123456789",
      accountName: "Test Organizer",
      updatedAt: new Date(Date.now() - accountAgeHours * 3600e3),
    },
  });
  return { organizer, event };
}

const admin = () => makeUser({ role: "ADMIN" });

describe("payout requests", () => {
  it("unverified organizers only get money from events that have ended", async () => {
    const { organizer, event } = await organizerWithSales({ ended: false, verified: false });
    let b = await balanceFor(organizer.id);
    expect(b.earnedKobo).toBe(600_000); // the organizer keeps the full N2,000 x 3
    expect(b.upcomingKobo).toBe(600_000);
    expect(b.verified).toBe(false);
    expect(b.lockedKobo).toBe(600_000);
    expect(b.availableKobo).toBe(0);
    await expect(requestWithdrawal(organizer, 100_000)).rejects.toThrow("once the event has ended");

    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5) } });
    b = await balanceFor(organizer.id);
    expect(b.availableKobo).toBe(600_000);
  });

  it("verified organizers get 70% as tickets sell and the rest when the event ends", async () => {
    const { organizer, event } = await organizerWithSales({ ended: false });
    let b = await balanceFor(organizer.id);
    expect(b).toMatchObject({ verified: true, upcomingKobo: 600_000, earlyKobo: 420_000, lockedKobo: 180_000, availableKobo: 420_000 });
    await expect(requestWithdrawal(organizer, 420_100)).rejects.toThrow("up to");
    await requestWithdrawal(organizer, 420_000);
    await expect(requestWithdrawal(organizer, MIN_WITHDRAWAL_KOBO)).rejects.toThrow("70% of each ticket sale");

    // Another sale releases 70% of it too.
    const tt = await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } });
    const { order } = await createOrder({ user: await makeUser(), ticketTypeId: tt.id, quantity: 1 });
    await fulfillOrder(order.reference, order.amountKobo);
    expect((await balanceFor(organizer.id)).availableKobo).toBe(140_000);

    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5) } });
    b = await balanceFor(organizer.id);
    expect(b.lockedKobo).toBe(0);
    expect(b.availableKobo).toBe(800_000 - 420_000);
  });

  it("a cancelled event's refunds after an early payout leave the organizer owing", async () => {
    const { organizer } = await organizerWithSales({ ended: false });
    await requestWithdrawal(organizer, 420_000);
    // The event is cancelled and every ticket refunded: nothing was earned, but 420,000 went out.
    await prisma.order.updateMany({ where: { event: { organizerId: organizer.id } }, data: { status: "REFUNDED" } });
    const b = await balanceFor(organizer.id);
    expect(b.balanceKobo).toBe(-420_000);
    expect(b.availableKobo).toBe(0);
  });

  it("records a request for an admin to pay and sets the money aside", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 250_000);
    expect(payout).toMatchObject({ kind: "WITHDRAWAL", status: "PENDING", amountKobo: 250_000, note: "To GTBank ••••6789 (Test Organizer)" });
    expect(payout.transferReference).toMatch(/^l4e-wd-/);
    const b = await balanceFor(organizer.id);
    expect(b.availableKobo).toBe(350_000);
    expect(b.pendingKobo).toBe(250_000);
    expect(b.paidOutKobo).toBe(250_000);
    const log = await prisma.auditLog.findFirst({ where: { targetId: payout.id } });
    expect(log?.action).toBe("WITHDRAWAL_REQUESTED");
  });

  it("has a minimum and can't go over what's available", async () => {
    const { organizer } = await organizerWithSales({ tickets: 1 });
    await expect(requestWithdrawal(organizer, MIN_WITHDRAWAL_KOBO - 100)).rejects.toThrow("smallest payout");
    await expect(requestWithdrawal(organizer, 200_100)).rejects.toThrow("up to");
    await expect(requestWithdrawal(organizer, 200_000)).resolves.toMatchObject({ status: "PENDING" });
    await expect(requestWithdrawal(organizer, MIN_WITHDRAWAL_KOBO)).rejects.toThrow("Nothing to withdraw");
  });

  it("needs a bank account, and can use a new one straight away (admins are warned)", async () => {
    const { organizer } = await organizerWithSales({ accountAgeHours: 0 });
    const account = await prisma.payoutAccount.findUniqueOrThrow({ where: { userId: organizer.id } });
    expect(accountIsNew(account)).toBe(true);
    expect(accountIsNew(account, Date.now() + 25 * 3600e3)).toBe(false);
    await expect(requestWithdrawal(organizer, 100_000)).resolves.toMatchObject({ status: "PENDING" });

    const noAccount = await makeUser({ role: "ORGANIZER" });
    await expect(requestWithdrawal(noAccount, 100_000)).rejects.toThrow("bank account");
  });

  it("can't spend the same money twice when two requests race", async () => {
    const { organizer } = await organizerWithSales();
    const results = await Promise.allSettled([requestWithdrawal(organizer, 600_000), requestWithdrawal(organizer, 600_000)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await balanceFor(organizer.id)).availableKobo).toBe(0);
  });

  it("marks a request paid with the transfer reference, once", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 600_000);
    const a = await admin();

    await expect(settleWithdrawal(payout.id, "SUCCESS", { adminId: a.id, reference: "  " })).rejects.toThrow("transfer reference");
    expect(await settleWithdrawal(payout.id, "SUCCESS", { adminId: a.id, reference: " FT2612220001 " })).toBe(true);
    expect(await settleWithdrawal(payout.id, "SUCCESS", { adminId: a.id, reference: "again" })).toBe(false);
    expect(await settleWithdrawal(payout.id, "FAILED", { adminId: a.id, reason: "too late" })).toBe(false);

    const saved = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(saved).toMatchObject({ status: "SUCCESS", reference: "FT2612220001", recordedById: a.id });
    expect(saved.completedAt).not.toBeNull();
    const b = await balanceFor(organizer.id);
    expect(b.pendingKobo).toBe(0);
    expect(b.paidOutKobo).toBe(600_000);
    expect(b.availableKobo).toBe(0);
    expect(await prisma.auditLog.count({ where: { targetId: payout.id, action: "WITHDRAWAL_SUCCESS" } })).toBe(1);
  });

  it("gives the money back when a request is declined, and only once", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 600_000);
    const a = await admin();

    await expect(settleWithdrawal(payout.id, "FAILED", { adminId: a.id })).rejects.toThrow("Say why");
    expect(await settleWithdrawal(payout.id, "FAILED", { adminId: a.id, reason: "Account name doesn't match" })).toBe(true);
    expect(await settleWithdrawal(payout.id, "FAILED", { adminId: a.id, reason: "again" })).toBe(false);
    expect(await settleWithdrawal(payout.id, "SUCCESS", { adminId: a.id, reference: "FT1" })).toBe(false); // a decline is final

    const saved = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(saved).toMatchObject({ status: "FAILED", failureReason: "Account name doesn't match" });
    expect((await balanceFor(organizer.id)).availableKobo).toBe(600_000);
  });

  it("gives the money back if the bank returns a paid payout", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 600_000);
    const a = await admin();
    // Only a paid payout can be returned.
    expect(await settleWithdrawal(payout.id, "REVERSED", { adminId: a.id, reason: "Bank returned it" })).toBe(false);
    await settleWithdrawal(payout.id, "SUCCESS", { adminId: a.id, reference: "FT1" });
    expect(await settleWithdrawal(payout.id, "REVERSED", { adminId: a.id, reason: "Bank returned it" })).toBe(true);
    expect((await balanceFor(organizer.id)).availableKobo).toBe(600_000);
  });

  it("refuses anything that isn't a payout request", async () => {
    const { organizer } = await organizerWithSales();
    const a = await admin();
    const manual = await prisma.payout.create({ data: { organizerId: organizer.id, amountKobo: 10_000, kind: "MANUAL", status: "SUCCESS" } });
    await expect(settleWithdrawal(manual.id, "REVERSED", { adminId: a.id, reason: "x" })).rejects.toThrow("not found");
    await expect(settleWithdrawal("nope", "SUCCESS", { adminId: a.id, reference: "x" })).rejects.toThrow("not found");
  });
});

describe("who is told", () => {
  afterEach(() => vi.restoreAllMocks());

  it("emails the admins and shows the request in their notifications", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { organizer } = await organizerWithSales();
    await requestWithdrawal(organizer, 250_000);
    await vi.waitFor(() => expect(log.mock.calls.some((c) => String(c[0]).includes("[Payout request] ₦2,500"))).toBe(true));

    const notes = await getNotifications(await admin());
    expect(notes.find((n) => n.id === "admin-payouts")?.title).toBe("1 payout request waiting (₦2,500)");
  });

  it("tells the organizer in their notifications when it's paid or declined", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { organizer } = await organizerWithSales();
    const a = await admin();
    const paid = await requestWithdrawal(organizer, 250_000);
    const declined = await requestWithdrawal(organizer, 100_000);
    expect((await getNotifications(organizer)).some((n) => n.id.startsWith("payout-"))).toBe(false);

    await settleWithdrawal(paid.id, "SUCCESS", { adminId: a.id, reference: "FT1" });
    await settleWithdrawal(declined.id, "FAILED", { adminId: a.id, reason: "Wrong account" });
    const notes = await getNotifications(organizer);
    expect(notes.find((n) => n.id === `payout-${paid.id}-SUCCESS`)?.title).toBe("₦2,500 has been sent to your bank");
    expect(notes.find((n) => n.id === `payout-${declined.id}-FAILED`)?.body).toContain("Reason: Wrong account");
    expect((await getNotifications(a)).some((n) => n.id === "admin-payouts")).toBe(false);
  });
});

describe("what the phone app reads", () => {
  it("gives organizers their earnings without the full account number", async () => {
    signedIn = null;
    expect((await earningsApi()).status).toBe(403);
    signedIn = await makeUser();
    expect((await earningsApi()).status).toBe(403);

    const { organizer } = await organizerWithSales({ ended: false });
    signedIn = organizer;
    const body = await (await earningsApi()).json();
    expect(body).toMatchObject({
      balance: { availableKobo: 420_000, lockedKobo: 180_000, verified: true },
      earlyPercent: 70,
      minimumKobo: MIN_WITHDRAWAL_KOBO,
      account: { bankName: "GTBank", last4: "6789", accountName: "Test Organizer" },
    });
    expect(JSON.stringify(body)).not.toContain("0123456789");
  });

  it("lists your own notifications, and only when logged in", async () => {
    signedIn = null;
    expect((await notificationsApi()).status).toBe(401);
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 250_000);
    await settleWithdrawal(payout.id, "SUCCESS", { adminId: (await admin()).id, reference: "FT1" });
    const ids = async () => ((await (await notificationsApi()).json()).notifications as { id: string }[]).map((n) => n.id);
    signedIn = organizer;
    expect(await ids()).toContain(`payout-${payout.id}-SUCCESS`);
    signedIn = await makeUser();
    expect(await ids()).not.toContain(`payout-${payout.id}-SUCCESS`);
  });
});
