import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { getTicketPage } from "@/lib/user-tickets";

/** One of the signed-in user's tickets (used by the mobile app): `{ ticket }`, or `{ sent }` if they sent it to a friend. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const page = await getTicketPage(user, (await params).code);
  if (!page) return jsonError("Ticket not found", 404);
  return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
}
