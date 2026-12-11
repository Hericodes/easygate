import { NextResponse } from "next/server";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { listBanks } from "@/lib/paystack";

/** Nigerian banks for the payout account picker. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
  try {
    return NextResponse.json({ banks: await listBanks() }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch {
    return jsonError("Couldn't load the list of banks. Try again.", 502);
  }
}
