import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { guestPagePreview } from "@/lib/event-tools";

/** What registered guests of a private or code-only event see right now. Organizer or admin only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const event = await loadManagedEvent(id, user);
    if (event.access === "PUBLIC") throw new UserError("Public events don't have guest pages");
    const { title, description, category, imageUrl, startsAt, endsAt, cancelReason } = event;
    return NextResponse.json(
      { event: { title, description, category, imageUrl, startsAt, endsAt, cancelReason }, guest: { name: user!.name, email: user!.email }, ...(await guestPagePreview(event)) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err) {
    return handleError(err);
  }
}
