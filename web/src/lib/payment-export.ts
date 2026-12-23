import { prisma } from "./db";

/**
 * The file a super admin downloads for Avenz Lab, so the hub can import the payments Look4Event took through Paystack
 * directly, before it moved onto the hub. It lists every paid-for order and free-event fee, whatever its status: the
 * hub checks each one with Paystack and records only what was really paid (payments already on the hub are skipped).
 * Once imported, old orders can be refunded through the hub like new ones, and anyone charged without a ticket gets it.
 */
export const EXPORT_COLUMNS = [
  "reference",
  "kind", // ticket | event_fee
  "amount_kobo",
  "currency",
  "status", // Look4Event's status: PAID, REFUNDED, REFUND_PENDING, PENDING, FAILED, EXPIRED
  "refund_with_paystack", // yes: a refund was already sent to Paystack (the hub leaves these to be checked by hand)
  "customer_name",
  "customer_email",
  "description",
  "created_at",
  "paid_at",
] as const;

type Row = Record<(typeof EXPORT_COLUMNS)[number], string | number | null>;

export async function paymentExportRows(): Promise<Row[]> {
  const [orders, fees] = await Promise.all([
    prisma.order.findMany({
      where: { amountKobo: { gt: 0 } },
      orderBy: { createdAt: "asc" },
      select: {
        reference: true,
        amountKobo: true,
        status: true,
        quantity: true,
        refundRequestedAt: true,
        createdAt: true,
        paidAt: true,
        user: { select: { name: true, email: true } },
        event: { select: { title: true } },
        ticketType: { select: { name: true } },
      },
    }),
    prisma.eventActivation.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        reference: true,
        amountKobo: true,
        status: true,
        createdAt: true,
        paidAt: true,
        user: { select: { name: true, email: true } },
        event: { select: { title: true } },
      },
    }),
  ]);
  return [
    ...orders.map((o) => ({
      reference: o.reference,
      kind: "ticket",
      amount_kobo: o.amountKobo,
      currency: "NGN",
      status: o.status,
      refund_with_paystack: o.status === "REFUND_PENDING" && o.refundRequestedAt ? "yes" : "no",
      customer_name: o.user.name,
      customer_email: o.user.email,
      description: `${o.quantity} × ${o.ticketType.name} · ${o.event.title}`,
      created_at: o.createdAt.toISOString(),
      paid_at: o.paidAt?.toISOString() ?? null,
    })),
    ...fees.map((a) => ({
      reference: a.reference,
      kind: "event_fee",
      amount_kobo: a.amountKobo,
      currency: "NGN",
      status: a.status,
      refund_with_paystack: "no",
      customer_name: a.user.name,
      customer_email: a.user.email,
      description: `Free-event fee · ${a.event.title}`,
      created_at: a.createdAt.toISOString(),
      paid_at: a.paidAt?.toISOString() ?? null,
    })),
  ];
}

/** One CSV cell. Text starting with = + - @ gets a ' in front, so a spreadsheet shows it instead of running it. */
export function csvCell(value: string | number | null) {
  if (value === null) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Row[]) {
  const lines = [EXPORT_COLUMNS.join(","), ...rows.map((r) => EXPORT_COLUMNS.map((c) => csvCell(r[c])).join(","))];
  // A BOM so Excel reads ₦ and × correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}
