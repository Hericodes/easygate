import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { audit } from "@/lib/audit";

const schema = z.object({ status: z.enum(["OPEN", "CLOSED"]) });

/** Mark a help request done (or reopen it). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const { status } = schema.parse(await req.json());
    const r = await prisma.supportRequest.update({
      where: { id },
      data: { status, closedAt: status === "CLOSED" ? new Date() : null },
    });
    await audit({
      actorId: admin!.id,
      action: status === "CLOSED" ? "SUPPORT_CLOSED" : "SUPPORT_REOPENED",
      targetType: "SUPPORT",
      targetId: id,
      summary: `${status === "CLOSED" ? "Closed" : "Reopened"} help request from ${r.name}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
