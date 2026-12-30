import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";

async function findEvent(slug: string) {
  return prisma.event.findFirst({ where: { slug, status: "APPROVED", published: true, access: { not: "PRIVATE" } }, select: { id: true } });
}

/** Save an event to your list. */
export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in to save events", 401);
    const event = await findEvent((await params).slug);
    if (!event) return jsonError("Event not found", 404);
    await prisma.savedEvent.upsert({
      where: { userId_eventId: { userId: user.id, eventId: event.id } },
      create: { userId: user.id, eventId: event.id },
      update: {},
    });
    return NextResponse.json({ saved: true });
  } catch (err) {
    return handleError(err);
  }
}

/** Remove it again. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const event = await prisma.event.findUnique({ where: { slug: (await params).slug }, select: { id: true } });
    if (event) await prisma.savedEvent.deleteMany({ where: { userId: user.id, eventId: event.id } });
    return NextResponse.json({ saved: false });
  } catch (err) {
    return handleError(err);
  }
}
