import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { sendStaffAdded } from "@/lib/notify";
import { later } from "@/lib/later";

/** Door staff for an event (organizer or admin only). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const staff = await prisma.eventStaff.findMany({
      where: { eventId: id },
      orderBy: { createdAt: "asc" },
      select: { id: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    });
    return NextResponse.json({ staff });
  } catch (err) {
    return handleError(err);
  }
}

const addSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter their email address") });

/** Add door staff by email. They need a Look4Event account; they can only scan tickets for this event. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const event = await loadManagedEvent(id, user);
    const { email } = addSchema.parse(await req.json());
    const person = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true } });
    if (!person) return jsonError("No Look4Event account uses that email. Ask them to sign up first, then add them.", 404);
    if (person.id === event.organizerId) return jsonError("That's the organizer's own account; it can already scan.");
    const count = await prisma.eventStaff.count({ where: { eventId: id } });
    if (count >= 20) return jsonError("An event can have up to 20 door staff");

    const existing = await prisma.eventStaff.findUnique({ where: { eventId_userId: { eventId: id, userId: person.id } } });
    if (existing) return jsonError(`${person.name} is already on the door for this event`, 409);
    const staff = await prisma.eventStaff.create({
      data: { eventId: id, userId: person.id },
      select: { id: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    });
    later(() => sendStaffAdded(id, person.id));
    return NextResponse.json({ staff });
  } catch (err) {
    return handleError(err);
  }
}

/** Remove door staff: ?userId=… */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const userId = new URL(req.url).searchParams.get("userId");
    if (!userId) return jsonError("Say who to remove");
    await prisma.eventStaff.deleteMany({ where: { eventId: id, userId } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
