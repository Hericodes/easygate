import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { decideRefundAsk } from "@/lib/refund-requests";

const schema = z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() });

/** Admin approves (refunds in full) or declines (with a reason the buyer sees) a buyer's refund request. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const { approve, note } = schema.parse(await req.json());
    const outcome = await decideRefundAsk(admin!, id, approve, note);
    return NextResponse.json({ outcome });
  } catch (err) {
    return handleError(err);
  }
}
