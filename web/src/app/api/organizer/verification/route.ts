import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { requestVerification } from "@/lib/organizer-verification";

/** "Get verified": the organizer asks an admin to verify them. */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const requestedAt = await requestVerification(user);
    return NextResponse.json({ ok: true, requestedAt });
  } catch (err) {
    return handleError(err);
  }
}
