import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { balances } from "@/lib/payouts";
import { audit } from "@/lib/audit";
import { later } from "@/lib/later";
import { sendPayoutRecorded } from "@/lib/notify";
import { money } from "@/lib/format";
import { assertVerifiedForPayout } from "@/lib/organizer-verification";

/** What every organizer is owed. */
export async function GET() {
  const admin = await getCurrentUser();
  if (!isAdmin(admin)) return jsonError("Admins only", 403);
  return NextResponse.json({ balances: await balances() });
}

const schema = z.object({
  organizerId: z.string().min(1),
  amountNaira: z.coerce.number().positive("Enter the amount you sent").max(100_000_000),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(300).optional(),
});

/** Records a payout an admin has made to an organizer (e.g. a bank transfer), and emails them. */
export async function POST(req: Request) {
  try {
    const admin = await getCurrentUser();
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    const data = schema.parse(await req.json());
    const organizer = await prisma.user.findUnique({ where: { id: data.organizerId }, select: { id: true, name: true } });
    if (!organizer) return jsonError("Organizer not found", 404);
    await assertVerifiedForPayout(organizer.id);
    const payout = await prisma.payout.create({
      data: {
        organizerId: organizer.id,
        amountKobo: Math.round(data.amountNaira * 100),
        reference: data.reference || null,
        note: data.note || null,
        recordedById: admin!.id,
      },
    });
    await audit({
      actorId: admin!.id,
      action: "PAYOUT_RECORDED",
      targetType: "PAYOUT",
      targetId: payout.id,
      summary: `Recorded a payout of ${money(payout.amountKobo)} to ${organizer.name}`,
      detail: { reference: payout.reference, note: payout.note },
    });
    later(() => sendPayoutRecorded(payout.id));
    return NextResponse.json({ payout });
  } catch (err) {
    return handleError(err);
  }
}
