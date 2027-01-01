import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { getNotifications } from "@/lib/notifications";

/**
 * The signed-in user's notifications, newest first, for the app (the website's page reads them directly).
 * `href` is a website path. The app remembers by itself which ones have been seen.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  return NextResponse.json({ notifications: await getNotifications(user) }, { headers: { "Cache-Control": "private, no-store" } });
}
