import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { newLinkCode } from "@/lib/tracking";

/** Tracking links for an event, with clicks, orders and revenue for each. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const [links, sales] = await Promise.all([
      prisma.trackingLink.findMany({ where: { eventId: id }, orderBy: { createdAt: "asc" } }),
      prisma.order.groupBy({
        by: ["source"],
        where: { eventId: id, status: "PAID", source: { not: null } },
        _sum: { quantity: true, amountKobo: true },
        _count: true,
      }),
    ]);
    const bySource = new Map(sales.map((s) => [s.source, s]));
    return NextResponse.json({
      links: links.map((l) => ({
        ...l,
        orders: bySource.get(l.code)?._count ?? 0,
        tickets: bySource.get(l.code)?._sum.quantity ?? 0,
        revenueKobo: bySource.get(l.code)?._sum.amountKobo ?? 0,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

const schema = z.object({ label: z.string().trim().min(1, "Name the link, e.g. Instagram bio").max(40) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const { label } = schema.parse(await req.json());
    if ((await prisma.trackingLink.count({ where: { eventId: id } })) >= 30) return jsonError("Up to 30 links per event");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const link = await prisma.trackingLink.create({ data: { eventId: id, label, code: newLinkCode() } });
        return NextResponse.json({ link });
      } catch (err) {
        // A code clash is very unlikely; try another.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      }
    }
    return jsonError("Couldn't make a link. Try again.", 500);
  } catch (err) {
    return handleError(err);
  }
}

/** ?linkId=… Orders already credited to it keep their record. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const linkId = new URL(req.url).searchParams.get("linkId");
    if (!linkId) return jsonError("Say which link to delete");
    await prisma.trackingLink.deleteMany({ where: { id: linkId, eventId: id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
