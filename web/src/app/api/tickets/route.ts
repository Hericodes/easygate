import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { getUserTickets } from "@/lib/user-tickets";
import { accountGuestEvents } from "@/lib/guests";
import { siteUrl } from "@/lib/site";

/**
 * The signed-in user's tickets, each with a QR code data URL, and `guestEvents`: the private and code-only
 * events they're registered for, each with `guestUrl` (their guest page, to open in the browser).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const [tickets, guestEvents] = await Promise.all([getUserTickets(user.id), accountGuestEvents(user)]);
  return NextResponse.json(
    { tickets, guestEvents: guestEvents.map((g) => ({ ...g, guestUrl: siteUrl() + g.guestPath })) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
