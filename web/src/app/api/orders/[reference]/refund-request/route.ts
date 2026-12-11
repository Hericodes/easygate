import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";
import { askForRefund, REASONS } from "@/lib/refund-requests";

const schema = z.object({
  reason: z.enum(REASONS, { message: "Choose a reason" }),
  details: z.string().trim().max(300).optional(),
});

/** The buyer asks for a refund on their order (only after the event's date, time or venue changed). */
export async function POST(req: Request, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    await enforce(`refund-ask:${user.id}`, 10, 3600, "Too many tries. Wait an hour and try again.");
    const { reference } = await params;
    const { reason, details } = schema.parse(await req.json());
    await askForRefund(user, reference, details ? `${reason}: ${details}` : reason);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
