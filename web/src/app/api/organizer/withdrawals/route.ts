import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";
import { balanceFor } from "@/lib/payouts";
import { MIN_WITHDRAWAL_KOBO, requestWithdrawal } from "@/lib/withdrawals";

/** The organizer's balance and withdrawal history. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
  const [balance, withdrawals] = await Promise.all([
    balanceFor(user.id),
    prisma.payout.findMany({ where: { organizerId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return NextResponse.json({ balance, withdrawals, minimumKobo: MIN_WITHDRAWAL_KOBO });
}

const schema = z.object({ amountNaira: z.coerce.number().positive("Enter an amount").max(100_000_000) });

/** Request a payout of earnings from ended events to the saved bank account (an admin sends it by bank transfer). */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
    await enforce(`withdraw:${user.id}`, 5, 3600, "Too many withdrawals in an hour. Try again later.");
    const { amountNaira } = schema.parse(await req.json());
    const payout = await requestWithdrawal(user, Math.round(amountNaira * 100));
    return NextResponse.json({ payout });
  } catch (err) {
    return handleError(err);
  }
}
