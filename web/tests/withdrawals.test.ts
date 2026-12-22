import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { balanceFor } from "@/lib/payouts";
import { accountHoldUntil, MIN_WITHDRAWAL_KOBO, requestWithdrawal, settleWithdrawal } from "@/lib/withdrawals";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

/** An organizer with `tickets` N2,000 tickets sold, a bank account past its 24-hour hold, and the event ended or not. */
async function organizerWithSales({ tickets = 3, ended = true, accountAgeHours = 48 } = {}) {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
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
  it("only counts money from events that have ended", async () => {
    const { organizer, event } = await organizerWithSales({ ended: false });
    let b = await balanceFor(organizer.id);
    expect(b.earnedKobo).toBe(600_000); // the organizer keeps the full N2,000 x 3
    expect(b.upcomingKobo).toBe(600_000);
    expect(b.availableKobo).toBe(0);
    await expect(requestWithdrawal(organizer, 100_000)).rejects.toThrow("once the event has ended");

    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5) } });
    b = await balanceFor(organizer.id);
    expect(b.availableKobo).toBe(600_000);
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

  it("needs a bank account that's been there 24 hours", async () => {
    const { organizer } = await organizerWithSales({ accountAgeHours: 2 });
    const account = await prisma.payoutAccount.findUniqueOrThrow({ where: { userId: organizer.id } });
    expect(accountHoldUntil(account)).not.toBeNull();
    await expect(requestWithdrawal(organizer, 100_000)).rejects.toThrow("For your security");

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
