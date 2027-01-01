import { ApiError } from "./api";
import { organizerApi } from "./organizer-api";
import { putFile } from "./upload";

/** The files guests can be given, by extension. The same list as the website (web/src/lib/material-types.ts). */
const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};
export const MATERIAL_MIMES = [...new Set(Object.values(FILE_TYPES))];

const extension = (name: string) => name.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? "";

export type PickedFile = { uri: string; name: string; size: number };

const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Why this file can't be used, or null. */
export function fileProblem(file: PickedFile, maxBytes: number) {
  if (!FILE_TYPES[extension(file.name)]) return "That type of file isn't allowed. Use PDF, PowerPoint, Word, Excel or an image.";
  if (file.size > maxBytes) return `That file is ${fileSize(file.size)}. Files can be up to ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  return null;
}

/** A file name that's safe in a storage path and still recognisable when downloaded. */
function safeName(name: string) {
  const base = name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 _-]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "file"}.${extension(name)}`;
}

/**
 * Uploads a guest material straight to private storage, as the website's form does with @vercel/blob: the website
 * gives a token for this one file, then the phone sends it. Returns where it's stored.
 */
export async function uploadMaterial(eventId: string, file: PickedFile, onProgress: (percent: number) => void) {
  const pathname = `materials/${eventId}/${safeName(file.name)}`;
  const { clientToken } = await organizerApi.materialUploadToken(eventId, pathname);
  const failed = "The upload didn't work. Check your internet connection and try again.";
  let answer: { ok: boolean; body: string };
  try {
    answer = await putFile(
      file.uri,
      `https://vercel.com/api/blob/?${new URLSearchParams({ pathname }).toString()}`,
      {
        authorization: `Bearer ${clientToken}`,
        "x-api-version": "13",
        // The token reads vercel_blob_client_<store>_<signature>.
        "x-vercel-blob-store-id": clientToken.split("_")[3] ?? "",
        "x-vercel-blob-access": "private",
        "x-content-type": FILE_TYPES[extension(file.name)],
      },
      onProgress,
    );
  } catch {
    throw new ApiError(failed, 0);
  }
  const stored = answer.ok ? (JSON.parse(answer.body) as { pathname?: string }).pathname : undefined;
  if (!stored) throw new ApiError("The upload didn't work. Please try again.", 502);
  return { filePath: stored, fileName: file.name };
}
