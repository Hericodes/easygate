/** The files guests of private and code-only events can be given. No server code here: the browser uses it too. */

export type Family = "pdf" | "zip" | "ole" | "jpeg" | "png" | "webp" | "gif";

/** The files guests can be given, by extension: what they're served as and what their first bytes must look like. */
export const FILE_TYPES: Record<string, { mime: string; family: Family; label: string }> = {
  pdf: { mime: "application/pdf", family: "pdf", label: "PDF" },
  ppt: { mime: "application/vnd.ms-powerpoint", family: "ole", label: "PowerPoint" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", family: "zip", label: "PowerPoint" },
  doc: { mime: "application/msword", family: "ole", label: "Word" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", family: "zip", label: "Word" },
  xls: { mime: "application/vnd.ms-excel", family: "ole", label: "Excel" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", family: "zip", label: "Excel" },
  jpg: { mime: "image/jpeg", family: "jpeg", label: "Image" },
  jpeg: { mime: "image/jpeg", family: "jpeg", label: "Image" },
  png: { mime: "image/png", family: "png", label: "Image" },
  webp: { mime: "image/webp", family: "webp", label: "Image" },
  gif: { mime: "image/gif", family: "gif", label: "Image" },
};
export const ALLOWED_MIMES = [...new Set(Object.values(FILE_TYPES).map((t) => t.mime))];

export const fileExt = (name: string) => name.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? "";
export const fileTypeOf = (name: string) => FILE_TYPES[fileExt(name)] ?? null;

/** A file name that's safe in a storage path and still recognisable when downloaded. */
export function safeFileName(name: string) {
  const ext = fileExt(name);
  const base = name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 _-]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "file"}.${ext}`;
}

export const formatBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);


/** Where an event's files go in storage. Uploads outside this folder are refused. */
export const materialFolder = (eventId: string) => `materials/${eventId}/`;
