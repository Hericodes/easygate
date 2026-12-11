import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";

/** Follow an organizer: you're emailed when they publish a new event. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in to follow organizers", 401);
    const { id } = await params;
    if (id === user.id) return jsonError("You can't follow yourself");
    const organizer = await prisma.user.findFirst({
      where: { id, role: { in: ["ORGANIZER", "ADMIN", "SUPER_ADMIN"] } },
      select: { id: true },
    });
    if (!organizer) return jsonError("Organizer not found", 404);
    await prisma.follow.upsert({
      where: { followerId_organizerId: { followerId: user.id, organizerId: id } },
      create: { followerId: user.id, organizerId: id },
      update: {},
    });
    return NextResponse.json({ following: true, followers: await prisma.follow.count({ where: { organizerId: id } }) });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { id } = await params;
    await prisma.follow.deleteMany({ where: { followerId: user.id, organizerId: id } });
    return NextResponse.json({ following: false, followers: await prisma.follow.count({ where: { organizerId: id } }) });
  } catch (err) {
    return handleError(err);
  }
}
