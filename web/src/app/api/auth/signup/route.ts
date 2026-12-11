import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { DEFAULT_CAMPUS, isCampus } from "@/lib/campus";
import { clientIp, enforce } from "@/lib/rate-limit";
import { sendVerifyEmail } from "@/lib/notify";
import { later } from "@/lib/later";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  campus: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    // Stops one person making accounts in bulk (e.g. to grab free tickets).
    await enforce(`signup-ip:${await clientIp()}`, 5, 3600, "Too many new accounts from this network. Try again in an hour.");
    const data = schema.parse(await req.json());
    const exists = await prisma.user.findUnique({ where: { email: data.email } });
    if (exists) return jsonError("An account with this email already exists. Log in, or reset your password.", 409);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        // Everyone starts as a student; organizer access is granted by an admin.
        campus: data.campus && isCampus(data.campus) ? data.campus : DEFAULT_CAMPUS,
        role: "STUDENT",
        passwordHash: await bcrypt.hash(data.password, 10),
      },
    });
    later(() => sendVerifyEmail(user));
    const token = await startSession(user);
    return NextResponse.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: false },
    });
  } catch (err) {
    return handleError(err);
  }
}
