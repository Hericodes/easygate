import { prisma } from "@/lib/db";
import { registrationByToken } from "@/lib/guests";
import { downloadLink, isReleased } from "@/lib/materials";
import { enforce, RateLimitError } from "@/lib/rate-limit";

const notAvailable = () => new Response("This file is not available", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * A guest downloads a file. Access is checked on every download (still registered, the item is released), then
 * the browser is sent to a storage link that stops working after a few minutes. The guest-page token never
 * leaves this site: the redirect carries no Referer.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; mid: string }> }) {
  const { token, mid } = await params;
  const reg = await registrationByToken(token);
  if (!reg || reg.event.cancelledAt) return notAvailable();
  const m = await prisma.eventMaterial.findFirst({ where: { id: mid, eventId: reg.eventId, kind: "FILE" } });
  if (!m?.filePath || !isReleased(m, reg.event)) return notAvailable();
  try {
    await enforce(`guest-download:${reg.id}`, 60, 600);
  } catch (err) {
    if (err instanceof RateLimitError) return new Response("Too many downloads. Try again in a few minutes.", { status: 429 });
    throw err;
  }
  return new Response(null, {
    status: 303,
    headers: { Location: await downloadLink(m.filePath), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
