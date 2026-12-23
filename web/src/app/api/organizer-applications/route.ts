import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer, needsEmailVerification } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { audit } from "@/lib/audit";

const schema = z.object({
  orgName: z.string().trim().min(2, "Enter your club, association or brand name").max(80),
  phone: z.string().trim().regex(/^\+?[0-9 ]{10,15}$/, "Enter a valid phone number"),
  eventTypes: z.string().trim().min(3, "Tell us what events you plan to host").max(200),
  socialHandle: z.string().trim().max(100).optional(),
  message: z.string().trim().max(1000).optional(),
});

/** The current user's latest hosting details, if any. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const application = await prisma.organizerApplication.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ application });
}

/**
 * "Start hosting": open hosting, so anyone with a confirmed email becomes an organizer at once. The details are
 * kept (as an approved application) for admins, who verify organizers before their first payout; until then
 * each of their events is reviewed before it goes live.
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    if (isOrganizer(user)) return jsonError("You're already an organizer");
    if (needsEmailVerification(user)) return jsonError("Confirm your email first, then start hosting", 403);

    const data = await schema.parseAsync(await req.json());
    const details = { ...data, socialHandle: data.socialHandle || null, message: data.message || null };
    const now = new Date();
    // An application from before open hosting becomes this one.
    const waiting = await prisma.organizerApplication.findFirst({ where: { userId: user.id, status: "PENDING" } });
    const [application] = await prisma.$transaction([
      waiting
        ? prisma.organizerApplication.update({ where: { id: waiting.id }, data: { ...details, status: "APPROVED", reviewedAt: now, reviewNote: null } })
        : prisma.organizerApplication.create({ data: { ...details, status: "APPROVED", reviewedAt: now, userId: user.id } }),
      prisma.user.updateMany({ where: { id: user.id, role: "STUDENT" }, data: { role: "ORGANIZER" } }),
    ]);
    await audit({
      actorId: user.id,
      action: "ORGANIZER_STARTED",
      targetType: "APPLICATION",
      targetId: application.id,
      summary: `${user.name} started hosting as ${data.orgName}`,
    });
    return NextResponse.json({ application });
  } catch (err) {
    return handleError(err);
  }
}
