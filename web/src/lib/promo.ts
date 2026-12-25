/**
 * Promo codes: an organizer's discount on their event's paid tickets.
 * - Percent off (1-90) or naira off. A naira code never takes more than 90% off a ticket, so every promo order
 *   still pays something (and a paid event can't be turned into a free one to skip the free-event fee).
 * - The 7% service fee is worked out on the discounted price. The organizer keeps the discounted price.
 * - Optional limits: total uses (counted in tickets), an end time, which ticket types, and pause.
 * One file decides the price, so the checkout preview and the order always agree.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { naira } from "./format";
import { ticketFee } from "./pricing";

export const PROMO_MAX_PERCENT = 90;
/** The smallest payment the Avenz hub takes (₦100). */
export const MIN_PAYMENT_KOBO = 100_00;
/** Codes are letters, digits and dashes, stored in upper case. */
export const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;

export const normalizeCode = (code: string) => code.trim().toUpperCase();

type Discount = { percentOff: number | null; amountOffKobo: number | null };
export type PromoRow = Discount & {
  id: string;
  code: string;
  maxUses: number | null;
  endsAt: Date | null;
  ticketTypeIds: string[];
  active: boolean;
  eventId: string;
};

/** "20% off" or "₦500 off". */
export const describeDiscount = (p: Discount) => (p.percentOff ? `${p.percentOff}% off` : `${naira(p.amountOffKobo ?? 0)} off`);

/** What the code takes off one ticket, in whole naira, never more than 90% of the price. Free tickets: nothing. */
export function discountPerTicket(priceKobo: number, promo: Discount) {
  if (priceKobo <= 0) return 0;
  const cap = Math.floor((priceKobo * PROMO_MAX_PERCENT) / 100 / 100) * 100;
  const wanted = promo.percentOff ? Math.round((priceKobo * promo.percentOff) / 100 / 100) * 100 : (promo.amountOffKobo ?? 0);
  return Math.max(0, Math.min(wanted, cap));
}

/** The order's money: ticket prices, the discount, the fee on the discounted price, and the total to pay. */
export function priceOrder(priceKobo: number, quantity: number, promo?: Discount | null) {
  const off = promo ? discountPerTicket(priceKobo, promo) : 0;
  const unitKobo = priceKobo - off;
  const feeKobo = ticketFee(unitKobo) * quantity;
  return {
    subtotalKobo: priceKobo * quantity,
    discountKobo: off * quantity,
    feeKobo,
    amountKobo: unitKobo * quantity + feeKobo,
  };
}

/** Tickets already taken with this code: paid orders, and orders being paid for right now. */
async function usesOf(db: Prisma.TransactionClient | typeof prisma, promoCodeId: string) {
  const used = await db.order.aggregate({
    where: {
      promoCodeId,
      OR: [{ status: "PAID" }, { status: "PENDING", expiresAt: { gt: new Date() } }],
    },
    _sum: { quantity: true },
  });
  return used._sum.quantity ?? 0;
}

/**
 * The code, checked for this ticket type and quantity. Throws a UserError the buyer can read when it can't be used.
 * Inside an order's transaction, pass `tx`: the code is locked so two buyers can't both take its last use.
 */
export async function usablePromo(
  input: { eventId: string; ticketType: { id: string; name: string; priceKobo: number }; quantity: number; code: string },
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma;
  const code = normalizeCode(input.code);
  const promo = PROMO_CODE_PATTERN.test(code)
    ? await db.promoCode.findUnique({ where: { eventId_code: { eventId: input.eventId, code } } })
    : null;
  if (!promo || !promo.active) throw new UserError("That promo code isn't valid for this event.");
  if (promo.endsAt && promo.endsAt.getTime() <= Date.now()) throw new UserError("That promo code has expired.");
  if (input.ticketType.priceKobo <= 0) throw new UserError("Free tickets don't need a promo code.");
  if (promo.ticketTypeIds.length && !promo.ticketTypeIds.includes(input.ticketType.id)) {
    throw new UserError(`That promo code doesn't work on ${input.ticketType.name} tickets.`);
  }
  if (promo.maxUses !== null) {
    if (tx) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`promo:${promo.id}`}))`;
    const left = promo.maxUses - (await usesOf(db, promo.id));
    if (left <= 0) throw new UserError("That promo code has been used up.");
    if (input.quantity > left) throw new UserError(`That promo code has ${left} use${left === 1 ? "" : "s"} left. Choose ${left} ticket${left === 1 ? "" : "s"} or fewer to use it.`);
  }
  const price = priceOrder(input.ticketType.priceKobo, input.quantity, promo);
  if (price.amountKobo < MIN_PAYMENT_KOBO) {
    throw new UserError(`With that code the total would be under ${naira(MIN_PAYMENT_KOBO)}, the smallest payment we can take. Add more tickets or pay without the code.`);
  }
  return { promo, price };
}

/** Each code with how many tickets it has given a discount on (paid orders only) and what it took off. */
export async function promoCodesWithUsage(eventId: string) {
  const [codes, sales] = await Promise.all([
    prisma.promoCode.findMany({ where: { eventId }, orderBy: { createdAt: "asc" } }),
    prisma.order.groupBy({
      by: ["promoCodeId"],
      where: { eventId, status: "PAID", promoCodeId: { not: null } },
      _sum: { quantity: true, discountKobo: true },
    }),
  ]);
  const byCode = new Map(sales.map((s) => [s.promoCodeId, s._sum]));
  return codes.map((c) => ({
    id: c.id,
    code: c.code,
    percentOff: c.percentOff,
    amountOffKobo: c.amountOffKobo,
    maxUses: c.maxUses,
    endsAt: c.endsAt?.toISOString() ?? null,
    ticketTypeIds: c.ticketTypeIds,
    active: c.active,
    used: byCode.get(c.id)?.quantity ?? 0,
    discountGivenKobo: byCode.get(c.id)?.discountKobo ?? 0,
  }));
}
export type PromoCodeView = Awaited<ReturnType<typeof promoCodesWithUsage>>[number];
