import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { eventOverviewJson } from "@/lib/event-overview";

/** The app's page for managing one event: its status, sales, guests and tools. Organizer or admin only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const event = await loadManagedEvent(id, await getCurrentUser());
    return NextResponse.json(await eventOverviewJson(event), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
