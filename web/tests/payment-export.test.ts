import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { csvCell, EXPORT_COLUMNS, paymentExportRows, toCsv } from "@/lib/payment-export";
import { makeEvent, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

describe("payments file for Avenz Lab", () => {
  it("lists paid-for orders and event fees, whatever their status, and leaves out free tickets", async () => {
    const { event, ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
    const buyer = await makeUser({ name: "=Ada, the buyer" });
    const paid = (await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2 })).order;
    await fulfillOrder(paid.reference, paid.amountKobo);
    const unpaid = (await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 })).order;
    const refunding = (await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 })).order;
    await fulfillOrder(refunding.reference, refunding.amountKobo);
    await prisma.order.update({ where: { id: refunding.id }, data: { status: "REFUND_PENDING", refundRequestedAt: new Date() } });
    const free = await makeEvent({ priceKobo: 0 });
    await createOrder({ user: await makeUser(), ticketTypeId: free.ticketType.id, quantity: 1 });
    await prisma.eventActivation.create({ data: { reference: "L4E_ACT_test1", amountKobo: 50_000, status: "PAID", paidAt: new Date(), eventId: event.id, userId: organizer.id } });

    const rows = await paymentExportRows();
    expect(rows.map((r) => r.reference).sort()).toEqual([paid.reference, refunding.reference, unpaid.reference, "L4E_ACT_test1"].sort());
    expect(rows.find((r) => r.reference === paid.reference)).toMatchObject({
      kind: "ticket",
      amount_kobo: paid.amountKobo,
      status: "PAID",
      refund_with_paystack: "no",
      customer_name: "=Ada, the buyer",
      description: "2 × Regular · Test Night",
    });
    expect(rows.find((r) => r.reference === unpaid.reference)).toMatchObject({ status: "PENDING", paid_at: null });
    expect(rows.find((r) => r.reference === refunding.reference)?.refund_with_paystack).toBe("yes");
    expect(rows.find((r) => r.reference === "L4E_ACT_test1")).toMatchObject({ kind: "event_fee", amount_kobo: 50_000, description: "Free-event fee · Test Night" });

    const csv = toCsv(rows);
    expect(csv.startsWith(`\uFEFF${EXPORT_COLUMNS.join(",")}\r\n`)).toBe(true);
    expect(csv).toContain(`"'=Ada, the buyer"`);
  });

  it("keeps spreadsheets from running cell contents", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell('Say "hi", then go')).toBe('"Say ""hi"", then go"');
    expect(csvCell(-5)).toBe("-5"); // numbers are left alone
    expect(csvCell(null)).toBe("");
  });
});
