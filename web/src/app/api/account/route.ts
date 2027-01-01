import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { accountOverview } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { isCampus } from "@/lib/campus";
import { sendVerifyEmail } from "@/lib/notify";
import { later } from "@/lib/later";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ]{10,15})?$/, "Enter a valid phone number")
    .optional(),
  campus: z.string().optional(),
  bio: z.string().trim().max(300, "Keep the bio under 300 characters").optional(),
});

/** The signed-in user's profile numbers and next event (used by the mobile app; /api/auth/me has their details). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  return NextResponse.json(await accountOverview(user), { headers: { "Cache-Control": "private, no-store" } });
}

/** Update the signed-in user's profile. A new email address has to be confirmed again. */
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const data = schema.parse(await req.json());
    if (data.campus !== undefined && !isCampus(data.campus)) return jsonError("Choose a campus from the list");

    const emailChanged = data.email !== user.email;
    if (emailChanged) {
      const taken = await prisma.user.findUnique({ where: { email: data.email } });
      if (taken) return jsonError("That email is already used by another account", 409);
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: data.name,
        email: data.email,
        // Left out = unchanged (the mobile app may not send it); an empty string clears it.
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
        ...(data.campus ? { campus: data.campus } : {}),
        ...(data.bio !== undefined ? { bio: data.bio || null } : {}),
        ...(emailChanged ? { emailVerifiedAt: null } : {}),
      },
      select: { id: true, name: true, email: true, phone: true, role: true, campus: true, bio: true, emailVerifiedAt: true },
    });
    if (emailChanged) later(() => sendVerifyEmail(updated));
    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleError(err);
  }
}
