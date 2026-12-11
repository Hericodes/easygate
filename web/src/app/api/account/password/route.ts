import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, startSession } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { enforce } from "@/lib/rate-limit";

const schema = z.object({
  // Optional only for Google accounts that don't have a password yet.
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8, "New password must be at least 8 characters").max(200),
});

/**
 * Changes (or first sets) the password. Every other device is signed out; this one stays signed in
 * with a fresh token (returned as `token` for the mobile app).
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { currentPassword, newPassword } = schema.parse(await req.json());

    const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (record.passwordHash && !(await bcrypt.compare(currentPassword ?? "", record.passwordHash))) {
      await enforce(`password-change:${user.id}`, 5, 900, "Too many wrong passwords. Try again in 15 minutes.");
      return jsonError("Current password is wrong", 400);
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), sessionVersion: { increment: 1 } },
    });
    const token = await startSession(updated);
    return NextResponse.json({ ok: true, token });
  } catch (err) {
    return handleError(err);
  }
}
