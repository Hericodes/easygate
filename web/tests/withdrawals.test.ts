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

describe("withdrawals", () => {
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

  it("sends the money and takes it off the balance", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 250_000);
    expect(payout).toMatchObject({ kind: "WITHDRAWAL", status: "SUCCESS", amountKobo: 250_000 }); // no Paystack in tests
    expect(payout.transferReference).toMatch(/^l4e-wd-/);
    const b = await balanceFor(organizer.id);
    expect(b.availableKobo).toBe(350_000);
    expect(b.paidOutKobo).toBe(250_000);
  });

  it("has a minimum and can't go over what's available", async () => {
    const { organizer } = await organizerWithSales({ tickets: 1 });
    await expect(requestWithdrawal(organizer, MIN_WITHDRAWAL_KOBO - 100)).rejects.toThrow("smallest withdrawal");
    await expect(requestWithdrawal(organizer, 200_100)).rejects.toThrow("up to");
    await expect(requestWithdrawal(organizer, 200_000)).resolves.toMatchObject({ status: "SUCCESS" });
  });

  it("needs a bank account that's been there 24 hours", async () => {
    const { organizer } = await organizerWithSales({ accountAgeHours: 2 });
    const account = await prisma.payoutAccount.findUniqueOrThrow({ where: { userId: organizer.id } });
    expect(accountHoldUntil(account)).not.toBeNull();
    await expect(requestWithdrawal(organizer, 100_000)).rejects.toThrow("For your security");

    const noAccount = await makeUser({ role: "ORGANIZER" });
    await expect(requestWithdrawal(noAccount, 100_000)).rejects.toThrow("bank account");
  });

  it("doesn't restart the hold when the same account is re-saved to set up withdrawals", async () => {
    const { organizer } = await organizerWithSales();
    const before = await prisma.payoutAccount.findUniqueOrThrow({ where: { userId: organizer.id } });
    // What the payout-account route does for an unchanged account.
    const after = await prisma.payoutAccount.update({
      where: { userId: organizer.id },
      data: { recipientCode: "RCP_test", updatedAt: before.updatedAt },
    });
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    expect(accountHoldUntil(after)).toBeNull();
  });

  it("can't spend the same money twice when two requests race", async () => {
    const { organizer } = await organizerWithSales();
    const results = await Promise.allSettled([requestWithdrawal(organizer, 600_000), requestWithdrawal(organizer, 600_000)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await balanceFor(organizer.id)).availableKobo).toBe(0);
  });

  it("gives the money back when Paystack says a transfer failed, and only once", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 600_000);
    await prisma.payout.update({ where: { id: payout.id }, data: { status: "PENDING" } }); // as if still on the way
    let b = await balanceFor(organizer.id);
    expect(b.pendingKobo).toBe(600_000);
    expect(b.availableKobo).toBe(0);

    expect(await settleWithdrawal(payout.transferReference!, "FAILED", "Account not found")).toBe(true);
    expect(await settleWithdrawal(payout.transferReference!, "FAILED")).toBe(false);
    expect(await settleWithdrawal(payout.transferReference!, "SUCCESS")).toBe(false); // a failure is final
    const saved = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(saved).toMatchObject({ status: "FAILED", failureReason: "Account not found" });
    b = await balanceFor(organizer.id);
    expect(b.availableKobo).toBe(600_000);
  });

  it("gives the money back if a sent transfer is reversed", async () => {
    const { organizer } = await organizerWithSales();
    const payout = await requestWithdrawal(organizer, 600_000);
    expect(await settleWithdrawal(payout.transferReference!, "REVERSED", "Bank returned it")).toBe(true);
    expect((await balanceFor(organizer.id)).availableKobo).toBe(600_000);
  });
});
