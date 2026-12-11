import { beforeEach, describe, expect, it, vi } from "vitest";

// Paystack switched on, with its transfer API faked.
const transfer = vi.hoisted(() => ({ initiate: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/paystack", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/paystack")>()),
  paystackEnabled: () => true,
  initiateTransfer: transfer.initiate,
  verifyTransfer: transfer.verify,
}));

import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { balanceFor } from "@/lib/payouts";
import { refreshWithdrawals, requestWithdrawal, settleWithdrawal } from "@/lib/withdrawals";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
  transfer.initiate.mockReset();
  transfer.verify.mockReset();
});

/** An organizer with N6,000 available from an ended event and a ready bank account. */
async function readyOrganizer() {
  const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
  // Paid with the mock (Paystack is faked "on" here, so mark it paid directly).
  const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 3 });
  await fulfillOrder(order.reference, order.amountKobo);
  await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 2 * 864e5) } });
  await prisma.payoutAccount.create({
    data: {
      userId: organizer.id,
      bankCode: "058",
      bankName: "GTBank",
      accountNumber: "0123456789",
      accountName: "Test Organizer",
      recipientCode: "RCP_test",
      updatedAt: new Date(Date.now() - 48 * 3600e3),
    },
  });
  return organizer;
}

describe("withdrawals through Paystack", () => {
  it("stays Processing when Paystack accepts it, even if it says success, until Paystack confirms", async () => {
    const organizer = await readyOrganizer();
    transfer.initiate.mockResolvedValue({ status: "success", transfer_code: "TRF_1" });
    const payout = await requestWithdrawal(organizer, 600_000);
    expect(payout).toMatchObject({ status: "PENDING", transferCode: "TRF_1", completedAt: null });
    expect((await balanceFor(organizer.id)).pendingKobo).toBe(600_000);

    // Paystack's transfer.success webhook
    await settleWithdrawal(payout.transferReference!, "SUCCESS");
    const paid = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(paid.status).toBe("SUCCESS");
    expect(paid.completedAt).not.toBeNull();
    expect((await balanceFor(organizer.id)).pendingKobo).toBe(0);
  });

  it("is marked failed and the money freed if Paystack refuses it", async () => {
    const organizer = await readyOrganizer();
    transfer.initiate.mockRejectedValue(new Error("Your balance is not enough to fulfil this request"));
    await expect(requestWithdrawal(organizer, 600_000)).rejects.toThrow("Your money is safe");
    const p = await prisma.payout.findFirstOrThrow({ where: { organizerId: organizer.id } });
    expect(p).toMatchObject({ status: "FAILED", failureReason: "Your balance is not enough to fulfil this request" });
    expect((await balanceFor(organizer.id)).availableKobo).toBe(600_000);
  });

  it("catches up from Paystack when the organizer opens the page, if the webhook went missing", async () => {
    const organizer = await readyOrganizer();
    transfer.initiate.mockResolvedValue({ status: "pending", transfer_code: "TRF_2" });
    const payout = await requestWithdrawal(organizer, 300_000);
    await prisma.payout.update({ where: { id: payout.id }, data: { createdAt: new Date(Date.now() - 10 * 60e3) } });

    transfer.verify.mockResolvedValue({ status: "success" });
    await refreshWithdrawals(organizer.id);
    expect(transfer.verify).toHaveBeenCalledWith(payout.transferReference);
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } })).status).toBe("SUCCESS");
  });

  it("doesn't bother Paystack about a withdrawal made moments ago", async () => {
    const organizer = await readyOrganizer();
    transfer.initiate.mockResolvedValue({ status: "pending", transfer_code: "TRF_3" });
    await requestWithdrawal(organizer, 300_000);
    await refreshWithdrawals(organizer.id);
    expect(transfer.verify).not.toHaveBeenCalled();
  });
});
