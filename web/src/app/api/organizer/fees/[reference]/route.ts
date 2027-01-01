import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";

/**
 * One of your hosting-fee payments by reference. The app polls this after the checkout closes, like
 * /api/orders/:reference for tickets. status: PENDING | PAID | FAILED
 */
export async function GET(_req: Request, { params }: { params: Promise<{ reference: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const { reference } = await params;
  const fee = await prisma.eventActivation.findUnique({
    where: { reference },
    select: { reference: true, status: true, amountKobo: true, userId: true, event: { select: { id: true, title: true, status: true, access: true } } },
  });
  if (!fee || fee.userId !== user.id) return jsonError("Payment not found", 404);
  const { userId: _userId, ...rest } = fee;
  return NextResponse.json({ fee: rest });
}
