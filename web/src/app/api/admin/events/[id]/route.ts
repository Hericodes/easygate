import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { later } from "@/lib/later";
import { sendEventReviewed } from "@/lib/notify";

const schema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().max(300).optional(),
});

/** Admin approves an event (it goes live) or rejects / takes it down (hidden from students). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const { action, note } = schema.parse(await req.json());

    const event = await prisma.event.findUnique({ where: { id }, select: { id: true, title: true, status: true } });
    if (!event) return jsonError("Event not found", 404);

    await prisma.event.update({
      where: { id },
      data: {
        status: action === "APPROVE" ? "APPROVED" : "REJECTED",
        reviewNote: action === "REJECT" ? note || null : null,
        reviewedAt: new Date(),
        // Re-approving clears the "edited since approval" flag.
        ...(action === "APPROVE" ? { editedAt: null } : {}),
      },
    });
    const wasLive = event.status === "APPROVED";
    await audit({
      actorId: admin!.id,
      action: action === "APPROVE" ? (wasLive ? "EVENT_RECHECKED" : "EVENT_APPROVED") : wasLive ? "EVENT_TAKEN_DOWN" : "EVENT_REJECTED",
      targetType: "EVENT",
      targetId: id,
      summary: `${action === "APPROVE" ? (wasLive ? "Re-checked" : "Approved") : wasLive ? "Took down" : "Rejected"} ${event.title}${note ? `: ${note}` : ""}`,
    });
    // Tell the organizer (and followers, for a new approval). Re-checking an already-live event sends nothing.
    if (!(action === "APPROVE" && wasLive)) later(() => sendEventReviewed(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
