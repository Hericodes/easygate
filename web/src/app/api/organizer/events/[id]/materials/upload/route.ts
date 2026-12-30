import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { enforce } from "@/lib/rate-limit";
import { ALLOWED_MIMES, filesEnabled, fileTypeOf, materialFolder, maxMaterialBytes, privateBlobToken } from "@/lib/materials";

/**
 * Lets the organizer's browser upload one file for their event straight to private storage (files can be bigger
 * than a request to this site may be). Only into the event's own folder, only allowed types, only up to the size
 * limit. The file's real type is checked again when it's saved as a material.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const event = await loadManagedEvent(id, user);
    if (event.access === "PUBLIC") throw new UserError("Guest materials are for private and code-only events");
    if (!filesEnabled()) throw new UserError("File uploads aren't set up yet", 503);
    const body = (await req.json()) as HandleUploadBody;
    if (body.type === "blob.generate-client-token") {
      await enforce(`material-upload:${user!.id}`, 60, 3600, "Too many uploads. Try again in a while.");
    }
    const result = await handleUpload({
      body,
      request: req,
      token: privateBlobToken(),
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(materialFolder(id)) || pathname.includes("..") || !fileTypeOf(pathname)) {
          throw new UserError("That type of file isn't allowed. Use PDF, PowerPoint, Word, Excel or an image.");
        }
        return {
          allowedContentTypes: ALLOWED_MIMES,
          maximumSizeInBytes: maxMaterialBytes(),
          addRandomSuffix: true,
          validUntil: Date.now() + 30 * 60e3,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleError(err);
  }
}
