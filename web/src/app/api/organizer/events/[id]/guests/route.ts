import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { guestList } from "@/lib/checkin";
import { scanAccess } from "@/lib/staff";

/** The guest list for offline scanning (organizer, admins and door staff). Ticket codes are hashed. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await scanAccess(await getCurrentUser(), id))) return jsonError("You can't scan tickets for this event", 403);
    return NextResponse.json(await guestList(id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
