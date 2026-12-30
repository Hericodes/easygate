import { del, get, head, issueSignedToken, presignUrl } from "@vercel/blob";
import { prisma } from "./db";
import { UserError } from "./api";
import { dateParts, hasEnded } from "./format";
import { fileTypeOf, formatBytes, materialFolder, type Family } from "./material-types";

export { ALLOWED_MIMES, FILE_TYPES, fileExt, fileTypeOf, formatBytes, materialFolder, safeFileName } from "./material-types";

/**
 * What a private or code-only event's registered guests get beside the meeting link: files, links and written
 * instructions. Each is released now, at a chosen time, or after the event ends; before that guests see only
 * its title and when it opens (the server leaves the contents out).
 *
 * Files live in private Vercel Blob storage. The organizer's browser uploads straight to storage (files can be
 * bigger than a request to this site may be), then the server checks the real file type from its first bytes and
 * its size before saving. Every download checks the guest's access and gets a link that works for 5 minutes.
 */

export const MATERIAL_KINDS = ["FILE", "LINK", "NOTE"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
export const RELEASES = ["NOW", "AT", "AFTER_END"] as const;
export type Release = (typeof RELEASES)[number];

export const MAX_MATERIALS_PER_EVENT = 50;
/** How long a download link works. */
export const DOWNLOAD_LINK_SECONDS = 5 * 60;

/** Private storage: BLOB_PRIVATE_READ_WRITE_TOKEN (a private Blob store), else the site's Blob store. */
export const privateBlobToken = () => process.env.BLOB_PRIVATE_READ_WRITE_TOKEN?.trim() || process.env.BLOB_READ_WRITE_TOKEN?.trim() || "";
export const filesEnabled = () => Boolean(privateBlobToken());

/** Largest file, in bytes. 25 MB unless MATERIAL_MAX_MB says otherwise. */
export function maxMaterialBytes() {
  const mb = Number(process.env.MATERIAL_MAX_MB);
  return (Number.isFinite(mb) && mb > 0 && mb <= 500 ? mb : 25) * 1024 * 1024;
}

/** Which kind of file these first bytes are, whatever the name says. */
export function sniffFamily(b: Uint8Array): Family | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, j) => b[i + j] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return "zip"; // .docx/.pptx/.xlsx are zip files
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return "ole"; // old .doc/.ppt/.xls
  if (at(0, 0xff, 0xd8, 0xff)) return "jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "gif";
  return null;
}


// ---------- Release ----------

type ReleaseFields = { release: string; releaseAt: Date | null };
type EventTimes = { startsAt: Date; endsAt: Date | null };

export function isReleased(m: ReleaseFields, event: EventTimes, now = new Date()) {
  if (m.release === "AT") return Boolean(m.releaseAt && m.releaseAt <= now);
  if (m.release === "AFTER_END") return hasEnded(event);
  return true;
}

/** "Available Sat 4 Jan, 3:00 pm" or "Available after the event". */
export function opensLabel(m: ReleaseFields) {
  if (m.release === "AFTER_END") return "Available after the event";
  if (m.release === "AT" && m.releaseAt) {
    const p = dateParts(m.releaseAt);
    return `Available ${p.weekday} ${p.day} ${p.month}, ${p.time}`;
  }
  return "";
}

// ---------- What guests see ----------

export type GuestMaterialView = {
  id: string;
  kind: MaterialKind;
  title: string;
  note: string | null;
  released: boolean;
  /** Before release: when it opens. The contents below are only there once released. */
  opens: string;
  url?: string;
  text?: string;
  fileLabel?: string;
};

/** An event's materials as a guest sees them now. Unreleased items carry no contents at all. */
export async function guestMaterials(event: EventTimes & { id: string }): Promise<GuestMaterialView[]> {
  const items = await prisma.eventMaterial.findMany({ where: { eventId: event.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const now = new Date();
  return items.map((m) => {
    const released = isReleased(m, event, now);
    const base = { id: m.id, kind: m.kind as MaterialKind, title: m.title, note: m.note, released, opens: released ? "" : opensLabel(m) };
    if (!released) return base;
    if (m.kind === "LINK") return { ...base, url: m.url ?? "" };
    if (m.kind === "NOTE") return { ...base, text: m.text ?? "" };
    return { ...base, fileLabel: `${fileTypeOf(m.fileName ?? "")?.label ?? "File"} · ${formatBytes(m.fileSize ?? 0)}` };
  });
}

// ---------- Organizer: adding and changing ----------

export type MaterialInput = {
  kind: MaterialKind;
  title: string;
  note?: string | null;
  url?: string | null;
  text?: string | null;
  /** FILE: the storage path the browser uploaded to, and the name it had. */
  filePath?: string | null;
  fileName?: string | null;
  release: Release;
  releaseAt?: Date | null;
};

/** Checks a file the organizer's browser uploaded: in this event's folder, an allowed type (by its bytes) and size. */
export async function verifyUploadedFile(eventId: string, filePath: string, fileName: string) {
  const token = privateBlobToken();
  if (!token) throw new UserError("File uploads aren't set up yet", 503);
  if (!filePath.startsWith(materialFolder(eventId)) || filePath.includes("..")) throw new UserError("Upload the file again", 400);
  const type = fileTypeOf(fileName);
  const refuse = async (message: string) => {
    await del(filePath, { token }).catch(() => {});
    throw new UserError(message);
  };
  if (!type || fileTypeOf(filePath)?.mime !== type.mime) return refuse("That type of file isn't allowed. Use PDF, PowerPoint, Word, Excel or an image.");
  const info = await head(filePath, { token }).catch(() => null);
  if (!info) throw new UserError("Upload the file again", 400);
  if (info.size > maxMaterialBytes()) return refuse(`Files can be up to ${Math.round(maxMaterialBytes() / 1024 / 1024)} MB`);
  if (info.size === 0) return refuse("That file is empty");
  const first = await firstBytes(filePath, token);
  if (sniffFamily(first) !== type.family) return refuse(`That file isn't really a ${type.label} file. Save it again and upload that.`);
  return { size: info.size, mime: type.mime };
}

async function firstBytes(filePath: string, token: string) {
  const res = await get(filePath, { access: "private", token, useCache: false, headers: { Range: "bytes=0-31" } });
  if (!res || res.statusCode !== 200) return new Uint8Array();
  const reader = res.stream.getReader();
  const chunk = await reader.read();
  await reader.cancel().catch(() => {});
  return chunk.value?.slice(0, 32) ?? new Uint8Array();
}

function checkInput(input: MaterialInput) {
  if (input.kind === "LINK" && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(input.url ?? "")) throw new UserError("Paste the full link, starting with https://");
  if (input.kind === "NOTE" && !input.text?.trim()) throw new UserError("Write the instructions");
  if (input.release === "AT" && !input.releaseAt) throw new UserError("Choose when guests can see it");
}

const contentFields = (input: MaterialInput) => ({
  title: input.title.trim(),
  note: input.note?.trim() || null,
  url: input.kind === "LINK" ? input.url!.trim() : null,
  text: input.kind === "NOTE" ? input.text!.trim() : null,
  release: input.release,
  releaseAt: input.release === "AT" ? input.releaseAt! : null,
});

export async function addMaterial(eventId: string, input: MaterialInput) {
  checkInput(input);
  const count = await prisma.eventMaterial.count({ where: { eventId } });
  if (count >= MAX_MATERIALS_PER_EVENT) throw new UserError(`An event can have up to ${MAX_MATERIALS_PER_EVENT} items`);
  let file = {};
  if (input.kind === "FILE") {
    if (!input.filePath || !input.fileName) throw new UserError("Choose a file");
    const checked = await verifyUploadedFile(eventId, input.filePath, input.fileName);
    file = { filePath: input.filePath, fileName: input.fileName.slice(0, 200), fileType: checked.mime, fileSize: checked.size };
  }
  const last = await prisma.eventMaterial.aggregate({ where: { eventId }, _max: { position: true } });
  return prisma.eventMaterial.create({ data: { eventId, kind: input.kind, ...contentFields(input), ...file, position: (last._max.position ?? -1) + 1 } });
}

/** Edits an item. A FILE with a new filePath replaces the file (the old one is deleted from storage). */
export async function updateMaterial(eventId: string, id: string, input: MaterialInput) {
  const current = await prisma.eventMaterial.findFirst({ where: { id, eventId } });
  if (!current) throw new UserError("Item not found", 404);
  if (input.kind !== current.kind) throw new UserError("Remove this item and add a new one instead");
  checkInput(input);
  let file = {};
  if (current.kind === "FILE" && input.filePath && input.filePath !== current.filePath) {
    const checked = await verifyUploadedFile(eventId, input.filePath, input.fileName ?? "");
    file = { filePath: input.filePath, fileName: (input.fileName ?? "").slice(0, 200), fileType: checked.mime, fileSize: checked.size };
  }
  const updated = await prisma.eventMaterial.update({ where: { id }, data: { ...contentFields(input), ...file } });
  if ("filePath" in file && current.filePath) await deleteStoredFile(current.filePath);
  return updated;
}

export async function removeMaterial(eventId: string, id: string) {
  const current = await prisma.eventMaterial.findFirst({ where: { id, eventId } });
  if (!current) throw new UserError("Item not found", 404);
  await prisma.eventMaterial.delete({ where: { id } });
  if (current.filePath) await deleteStoredFile(current.filePath);
}

/** Puts the event's items in this order (ids not listed keep their place after the listed ones). */
export async function reorderMaterials(eventId: string, ids: string[]) {
  const items = await prisma.eventMaterial.findMany({ where: { eventId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const known = new Set(items.map((i) => i.id));
  const order = [...ids.filter((id) => known.has(id)), ...items.map((i) => i.id).filter((id) => !ids.includes(id))];
  await prisma.$transaction(order.map((id, position) => prisma.eventMaterial.update({ where: { id }, data: { position } })));
}

async function deleteStoredFile(filePath: string) {
  const token = privateBlobToken();
  if (token) await del(filePath, { token }).catch((err) => console.error("Couldn't delete a material file", filePath, err));
}

export type MaterialView = {
  id: string;
  kind: MaterialKind;
  title: string;
  note: string | null;
  url: string | null;
  text: string | null;
  fileName: string | null;
  fileLabel: string | null;
  release: Release;
  releaseAt: string | null;
  released: boolean;
  opens: string;
};

/** Everything, for the organizer. */
export async function organizerMaterials(event: EventTimes & { id: string }): Promise<MaterialView[]> {
  const items = await prisma.eventMaterial.findMany({ where: { eventId: event.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  return items.map((m) => ({
    id: m.id,
    kind: m.kind as MaterialKind,
    title: m.title,
    note: m.note,
    url: m.url,
    text: m.text,
    fileName: m.fileName,
    fileLabel: m.kind === "FILE" ? `${fileTypeOf(m.fileName ?? "")?.label ?? "File"} · ${formatBytes(m.fileSize ?? 0)}` : null,
    release: m.release as Release,
    releaseAt: m.releaseAt?.toISOString() ?? null,
    released: isReleased(m, event),
    opens: opensLabel(m),
  }));
}

// ---------- Downloads ----------

/** A link to the file that works for a few minutes. Callers check access first. */
export async function downloadLink(filePath: string) {
  const token = privateBlobToken();
  if (!token) throw new UserError("File downloads aren't set up", 503);
  const validUntil = Date.now() + DOWNLOAD_LINK_SECONDS * 1000;
  const signed = await issueSignedToken({ token, pathname: filePath, operations: ["get"], validUntil });
  const { presignedUrl } = await presignUrl(signed, { operation: "get", pathname: filePath, validUntil, access: "private" });
  return presignedUrl;
}
