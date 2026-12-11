import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleError } from "@/lib/api";
import { clientIp, enforce, hit } from "@/lib/rate-limit";
import { sendPasswordReset } from "@/lib/notify";
import { later } from "@/lib/later";

const schema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email") });

/**
 * Emails a password-reset link. Always answers the same way, so it can't be used to find out
 * which emails have accounts. Works for Google-only accounts too (it adds a password).
 */
export async function POST(req: Request) {
  try {
    const { email } = schema.parse(await req.json());
    await enforce(`forgot-ip:${await clientIp()}`, 10, 3600);
    // A few emails per address per hour, so nobody can flood someone's inbox.
    const perEmail = await hit(`forgot:${email}`, 3, 3600);
    if (perEmail.allowed) {
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, name: true } });
      if (user) later(() => sendPasswordReset(user));
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
