import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { shareLinks, shareLinkUrl } from "@/lib/event-tools";
import { newLinkCode } from "@/lib/tracking";

/** Share links for an event, with the clicks, tickets and earnings each one brought. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    return NextResponse.json({ links: await shareLinks(id) });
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
        return NextResponse.json({ link: { ...link, url: shareLinkUrl(link.code), orders: 0, tickets: 0, revenueKobo: 0 } });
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
