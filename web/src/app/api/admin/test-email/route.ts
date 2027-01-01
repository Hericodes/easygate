import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { checkEmail } from "@/lib/email-check";
import { enforce } from "@/lib/rate-limit";

/** Sends a test email to the admin's own address only, and returns the reason if it fails. */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user || !isAdmin(user)) return jsonError("Admins only", 403);
    await enforce(`test-email:${user.id}`, 5, 600, "You've sent a few test emails already. Wait 10 minutes and try again.");
    return NextResponse.json(await checkEmail(user.email));
  } catch (err) {
    return handleError(err);
  }
}
