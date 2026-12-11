// Moves pictures stored in the database to Vercel Blob, so the database stays small.
// Links don't change: /api/images/<id> redirects to the Blob copy afterwards.
//
// Usage (from the web folder), with DATABASE_URL and BLOB_READ_WRITE_TOKEN set in .env:
//   node --env-file=.env scripts/move-images-to-blob.mjs            # moves everything
//   node --env-file=.env scripts/move-images-to-blob.mjs --dry-run  # only counts
import { createRequire } from "node:module";
import { put } from "@vercel/blob";

const { PrismaClient } = createRequire(import.meta.url)("@prisma/client");
const prisma = new PrismaClient();
const dryRun = process.argv.includes("--dry-run");

if (!process.env.BLOB_READ_WRITE_TOKEN) {
  console.error("Set BLOB_READ_WRITE_TOKEN first (Vercel → Storage → your Blob store → .env.local tab).");
  process.exit(1);
}

let moved = 0;
let bytes = 0;
try {
  for (;;) {
    const batch = await prisma.image.findMany({
      where: { blobUrl: null, data: { not: null } },
      select: { id: true, kind: true, mimeType: true, uploaderId: true, data: true },
      take: 20,
    });
    if (!batch.length) break;
    if (dryRun) {
      const total = await prisma.image.count({ where: { blobUrl: null, data: { not: null } } });
      console.log(`${total} pictures would be moved.`);
      break;
    }
    for (const image of batch) {
      const ext = image.mimeType.split("/")[1];
      const blob = await put(`${image.kind.toLowerCase()}s/${image.uploaderId}.${ext}`, Buffer.from(image.data), {
        access: "public",
        contentType: image.mimeType,
        addRandomSuffix: true,
        cacheControlMaxAge: 31536000,
      });
      // Keep the bytes until the Blob copy is recorded, then drop them.
      await prisma.image.update({ where: { id: image.id }, data: { blobUrl: blob.url, data: null } });
      moved++;
      bytes += image.data.length;
    }
    console.log(`Moved ${moved} pictures (${(bytes / 1024 / 1024).toFixed(1)} MB) so far…`);
  }
  if (!dryRun) console.log(`Done. Moved ${moved} pictures.`);
} finally {
  await prisma.$disconnect();
}
