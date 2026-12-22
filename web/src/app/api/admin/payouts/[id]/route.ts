import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { settleWithdrawal } from "@/lib/withdrawals";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid"), reference: z.string().trim().min(3, "Enter the bank transfer reference").max(100) }),
  z.object({ action: z.literal("decline"), reason: z.string().trim().min(5, "Say why (at least 5 characters)").max(300) }),
  z.object({ action: z.literal("reversed"), reason: z.string().trim().min(5, "Say what the bank said (at least 5 characters)").max(300) }),
]);

/**
 * An admin's decision on an organizer's payout request, after sending (or not sending) the money outside the app:
 * paid (with the transfer reference), decline (money back to the organizer's balance), or reversed (the bank sent a
 * paid payout back). The organizer is emailed.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!admin || !isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const body = schema.parse(await req.json());
    const done =
      body.action === "paid"
        ? await settleWithdrawal(id, "SUCCESS", { adminId: admin.id, reference: body.reference })
        : await settleWithdrawal(id, body.action === "decline" ? "FAILED" : "REVERSED", { adminId: admin.id, reason: body.reason });
    if (!done) return jsonError("Someone already dealt with this request. Refresh the page.", 409);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
