import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { clear, clientIp, enforce } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

// Wrong passwords allowed per account, and attempts per network, before waiting.
const PER_ACCOUNT = { limit: 5, windowSeconds: 15 * 60 };
const PER_IP = { limit: 30, windowSeconds: 15 * 60 };

export async function POST(req: Request) {
  try {
    const data = schema.parse(await req.json());
    const accountKey = `login:${data.email}`;
    await enforce(`login-ip:${await clientIp()}`, PER_IP.limit, PER_IP.windowSeconds);

    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user && !user.passwordHash) {
      return jsonError("This account uses Google sign-in. Tap “Continue with Google”, or reset your password to add one.", 401);
    }
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash!))) {
      // Counts only failures, so a student who mistypes once isn't punished later.
      await enforce(
        accountKey,
        PER_ACCOUNT.limit,
        PER_ACCOUNT.windowSeconds,
        "Too many wrong passwords. Wait 15 minutes, or reset your password.",
      );
      return jsonError("Wrong email or password", 401);
    }
    await clear(accountKey);
    const token = await startSession(user);
    return NextResponse.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: Boolean(user.emailVerifiedAt) },
    });
  } catch (err) {
    return handleError(err);
  }
}
