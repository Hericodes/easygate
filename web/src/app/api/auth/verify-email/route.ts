import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";
import { sendVerifyEmail } from "@/lib/notify";

/** Sends the signed-in user a new confirmation link. (The link itself opens /verify-email.) */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    if (user.emailVerifiedAt) return NextResponse.json({ ok: true, alreadyVerified: true });
    await enforce(`verify-resend:${user.id}`, 3, 3600, "We've sent a few links already. Check your spam folder, or try again in an hour.");
    const full = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, name: true } });
    await sendVerifyEmail(full);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
