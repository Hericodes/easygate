import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { checkInTicket } from "@/lib/checkin";
import { scanAccess } from "@/lib/staff";

const schema = z.object({
  eventId: z.string().min(1),
  scans: z
    .array(z.object({ code: z.string().trim().toUpperCase().min(4).max(40), at: z.coerce.date() }))
    .max(500, "Send at most 500 scans at a time"),
});

/**
 * Uploads check-ins a door made while offline. Each is applied in scan order with its real time.
 * ALREADY_USED in the reply means another door (or an earlier upload) let that ticket in first.
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { eventId, scans } = schema.parse(await req.json());
    if (!(await scanAccess(user, eventId))) return jsonError("You can't check in guests for this event", 403);

    const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { startsAt: true } });
    const earliest = event.startsAt.getTime() - 24 * 3600e3;
    const results = [];
    for (const s of [...scans].sort((a, b) => a.at.getTime() - b.at.getTime())) {
      // Phone clocks can be wrong: keep the time between a day before the event and now.
      const at = new Date(Math.min(Date.now(), Math.max(earliest, s.at.getTime())));
      results.push(await checkInTicket(eventId, s.code, at));
    }
    return NextResponse.json({ results });
  } catch (err) {
    return handleError(err);
  }
}
