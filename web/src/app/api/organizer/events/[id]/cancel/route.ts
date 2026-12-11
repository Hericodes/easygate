import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { cancelEvent } from "@/lib/event-manage";

const schema = z.object({ reason: z.string().trim().min(5, "Tell ticket holders why (a short sentence)").max(300) });

/** Cancel an event: sales stop, tickets stop working, every paid order is refunded. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { id } = await params;
    const { reason } = schema.parse(await req.json());
    const result = await cancelEvent(id, user, reason);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleError(err);
  }
}
