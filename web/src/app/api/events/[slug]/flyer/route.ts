import sharp from "sharp";
import { prisma } from "@/lib/db";
import { loadFlyerBytes } from "@/lib/images";

export const runtime = "nodejs";

/**
 * The event's flyer as a JPEG photo, for the Share button: phones send it like any other picture (WhatsApp
 * shows it full size, with the caption and link under it). Uploads can be WebP, which some apps treat as a
 * sticker or a file, hence the JPEG. Only for events anyone can see.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await prisma.event.findUnique({ where: { slug }, select: { imageUrl: true, status: true, published: true, access: true } });
  const bytes = event?.published && event.status === "APPROVED" && event.access !== "PRIVATE" ? await loadFlyerBytes(event.imageUrl) : null;
  const jpeg = bytes
    ? await sharp(bytes)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 86, mozjpeg: true })
        .toBuffer()
        .catch(() => null)
    : null;
  if (!jpeg) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(jpeg.length),
      "Content-Disposition": `inline; filename="${slug}.jpg"`,
      "X-Content-Type-Options": "nosniff",
      // The link carries the flyer's id (?v=), so a new flyer is a new address; a day keeps take-downs quick.
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
