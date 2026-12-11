import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/** The signed-in user (or null), with the profile fields the apps need to edit it. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ user: null });
  const extra = await prisma.user.findUnique({
    where: { id: user.id },
    select: { phone: true, bio: true, passwordHash: true, googleId: true },
  });
  return NextResponse.json({
    user: {
      ...user,
      phone: extra?.phone ?? null,
      bio: extra?.bio ?? null,
      hasPassword: Boolean(extra?.passwordHash),
      googleLinked: Boolean(extra?.googleId),
    },
  });
}
