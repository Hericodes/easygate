import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { loadManagedEvent } from "@/lib/event-manage";
import { downloadLink } from "@/lib/materials";

/** The organizer opens one of their event's files: a link that works for a few minutes. The app asks for it as JSON (?as=json) and opens it itself. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; mid: string }> }) {
  try {
    const { id, mid } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const m = await prisma.eventMaterial.findFirst({ where: { id: mid, eventId: id, kind: "FILE" } });
    if (!m?.filePath) throw new UserError("File not found", 404);
    if (new URL(req.url).searchParams.get("as") === "json") {
      return Response.json({ url: await downloadLink(m.filePath) }, { headers: { "Cache-Control": "no-store" } });
    }
    return new Response(null, { status: 303, headers: { Location: await downloadLink(m.filePath), "Cache-Control": "no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
