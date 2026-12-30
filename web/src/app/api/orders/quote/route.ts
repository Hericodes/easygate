import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";
import { describeDiscount, usablePromo } from "@/lib/promo";

const schema = z.object({
  ticketTypeId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(10),
  promoCode: z.string().trim().min(1, "Enter a promo code").max(30),
});

/**
 * Checks a promo code for the checkout and returns the price with it. Nothing is held or saved: the order checks
 * the code again when it is placed (it may have run out in between).
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    await enforce(`promo:${user.id}`, 30, 600, "Too many promo code tries. Wait a few minutes and try again.");
    const { ticketTypeId, quantity, promoCode } = schema.parse(await req.json());
    const tt = await prisma.ticketType.findUnique({ where: { id: ticketTypeId }, include: { event: { select: { id: true, published: true, status: true, access: true } } } });
    if (!tt || !tt.event.published || tt.event.status !== "APPROVED" || tt.event.access !== "PUBLIC") return jsonError("Ticket not found", 404);
    const { promo, price } = await usablePromo({ eventId: tt.event.id, ticketType: tt, quantity, code: promoCode });
    return NextResponse.json({ code: promo.code, label: describeDiscount(promo), ...price });
  } catch (err) {
    return handleError(err);
  }
}
