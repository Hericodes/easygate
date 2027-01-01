import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { FeeTopUpError } from "@/lib/activation";
import { eventInput } from "@/lib/event-input";
import { loadManagedEvent, updateEvent } from "@/lib/event-manage";
import { eventEditInfo } from "@/lib/event-tools";

/** The event with its ticket types, and what the edit form needs beside it (`edit`), for the organizer (or an admin). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const event = await loadManagedEvent(id, user);
    return NextResponse.json({ event, edit: await eventEditInfo(event, user!) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}

/** Edit an event. Same body as POST /api/events; ticket types keep their `id`. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const data = eventInput.parse(await req.json());
    const event = await updateEvent(id, user!, data);
    return NextResponse.json({ event });
  } catch (err) {
    // The form offers to pay the difference, then save again.
    if (err instanceof FeeTopUpError) {
      return NextResponse.json({ error: err.message, topUp: { ...err.target, amountKobo: err.amountKobo } }, { status: err.status });
    }
    return handleError(err);
  }
}
