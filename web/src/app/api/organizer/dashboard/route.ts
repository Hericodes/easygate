import { NextResponse } from "next/server";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { dashboardJson, organizerDashboard } from "@/lib/organizer-dashboard";

/** The app's organizer dashboard: events by stage, money, and the last 7 days. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    if (!isOrganizer(user)) return jsonError("Organizers only", 403);
    return NextResponse.json(dashboardJson(await organizerDashboard(user)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
