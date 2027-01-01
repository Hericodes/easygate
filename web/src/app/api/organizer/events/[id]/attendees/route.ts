import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { eventAttendees } from "@/lib/event-tools";

/** Everyone holding a ticket for the event. Organizer or admin only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const event = await loadManagedEvent(id, await getCurrentUser());
    return NextResponse.json({ event: { title: event.title }, ...(await eventAttendees(id)) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
