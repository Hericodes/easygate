import { NextResponse } from "next/server";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { sendPinResetCode } from "@/lib/withdrawal-pin";

/** Forgot PIN: emails a code. `sentTo` is the address, partly hidden. */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
    return NextResponse.json({ sentTo: await sendPinResetCode(user.id) });
  } catch (err) {
    return handleError(err);
  }
}
