import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { sendDeletionCode } from "@/lib/delete-account";

/** Emails the code that confirms deleting an account without a password. */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    return NextResponse.json({ sentTo: await sendDeletionCode(user.id) });
  } catch (err) {
    return handleError(err);
  }
}
