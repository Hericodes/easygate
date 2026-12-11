import { prisma } from "@/lib/db";

const FOREVER = "public, max-age=31536000, s-maxage=31536000, immutable";

/**
 * Serves an uploaded picture. A picture never changes once uploaded (a new one gets a new id),
 * so browsers and Vercel's CDN may keep it for a year and the database is only read once.
 * Pictures kept in Vercel Blob are a permanent redirect to the Blob address.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const image = /^[a-z0-9]{20,40}$/.test(id)
    ? await prisma.image.findUnique({ where: { id }, select: { data: true, blobUrl: true, mimeType: true } })
    : null;
  if (!image || (!image.data && !image.blobUrl)) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (!image.data) {
    return new Response(null, { status: 308, headers: { Location: image.blobUrl!, "Cache-Control": FOREVER } });
  }

  return new Response(Buffer.from(image.data), {
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": String(image.data.length),
      "Cache-Control": FOREVER,
      // Never let the browser treat an upload as anything but a picture.
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}
