import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { checkInTicket } from "@/lib/checkin";
import { scanAccess } from "@/lib/staff";

const schema = z.object({
  eventId: z.string().min(1),
  code: z.string().trim().toUpperCase().min(4).max(40),
});

/**
 * Validates a scanned ticket for an event and checks it in.
 * result: VALID (now checked in) | ALREADY_USED | WRONG_EVENT | NOT_FOUND | VOID (refunded, cancelled or sent on)
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { eventId, code } = schema.parse(await req.json());
    if (!(await scanAccess(user, eventId))) {
      return jsonError("You can only check in guests for your own events, or events you're door staff for", 403);
    }
    return NextResponse.json(await checkInTicket(eventId, code));
  } catch (err) {
    return handleError(err);
  }
}
