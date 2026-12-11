import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { consumeToken } from "@/lib/auth-tokens";
import { clear } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

/**
 * Sets a new password from an emailed link, signs out every other device (old sessions stop working),
 * and signs this browser in. Opening the link also proves the email address, so it's marked confirmed.
 */
export async function POST(req: Request) {
  try {
    const { token, password } = schema.parse(await req.json());
    const row = await consumeToken(token, "RESET_PASSWORD");
    if (!row) return jsonError("This link has expired or was already used. Ask for a new one.", 400);

    const user = await prisma.user.update({
      where: { id: row.userId },
      data: {
        passwordHash: await bcrypt.hash(password, 10),
        sessionVersion: { increment: 1 },
        emailVerifiedAt: row.user.email === row.email ? new Date() : undefined,
      },
    });
    await clear(`login:${user.email}`);
    const sessionToken = await startSession(user);
    return NextResponse.json({ ok: true, token: sessionToken });
  } catch (err) {
    return handleError(err);
  }
}
