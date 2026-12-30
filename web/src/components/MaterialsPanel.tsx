"use client";

import { useState } from "react";
import { upload } from "@vercel/blob/client";
import type { MaterialView } from "@/lib/materials";
import { fileTypeOf, formatBytes, materialFolder, safeFileName } from "@/lib/material-types";
import { ChevronLeftIcon, ChevronRightIcon, FileTextIcon, LinkIcon, LockIcon, PencilIcon, PlusIcon, TrashIcon } from "./icons";

type Kind = "FILE" | "LINK" | "NOTE";
type Release = "NOW" | "AT" | "AFTER_END";

const KINDS: { value: Kind; label: string; hint: string }[] = [
  { value: "FILE", label: "File", hint: "Slides, a PDF, a spreadsheet or a picture" },
  { value: "LINK", label: "Link", hint: "A form, a shared folder, a website" },
  { value: "NOTE", label: "Instructions", hint: "Dress code, what to bring, how to join" },
];

/** A datetime-local value is Lagos time, like the rest of the organizer's forms. */
const fromLagos = (v: string) => new Date(`${v}:00+01:00`).toISOString();
const toLagos = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 3600e3);
  return d.toISOString().slice(0, 16);
};

const kindIcon = (k: Kind) => (k === "LINK" ? <LinkIcon className="h-4 w-4" /> : <FileTextIcon className="h-4 w-4" />);

/** The organizer adds, orders, edits, replaces and removes what their guests get. */
export default function MaterialsPanel({
  eventId,
  initial,
  filesEnabled,
  maxBytes,
}: {
  eventId: string;
  initial: MaterialView[];
  filesEnabled: boolean;
  maxBytes: number;
}) {
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState<string | "new" | null>(initial.length ? null : "new");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(method: string, body?: unknown, query = "") {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/materials${query}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return false;
      }
      setItems(data.items);
      return true;
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function move(i: number, by: -1 | 1) {
    const order = items.map((m) => m.id);
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setItems((list) => order.map((id) => list.find((m) => m.id === id)!));
    void call("PUT", { order });
  }

  return (
    <div className="space-y-4">
      {error && !editing && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{items.length ? `${items.length} ${items.length === 1 ? "item" : "items"}, in the order guests see them` : "Nothing added yet."}</p>
          {editing !== "new" && (
            <button type="button" onClick={() => setEditing("new")} className="btn-primary px-4">
              <PlusIcon className="h-4 w-4" /> Add
            </button>
          )}
        </div>
        {items.length > 0 && (
          <ul className="mt-3 divide-y divide-line">
            {items.map((m, i) =>
              editing === m.id ? (
                <li key={m.id} className="py-3">
                  <MaterialForm
                    eventId={eventId}
                    item={m}
                    filesEnabled={filesEnabled}
                    maxBytes={maxBytes}
                    busy={busy}
                    error={error}
                    onCancel={() => {
                      setEditing(null);
                      setError("");
                    }}
                    onSave={async (data) => (await call("PATCH", { id: m.id, ...data })) && setEditing(null)}
                    setBusy={setBusy}
                    setError={setError}
                  />
                </li>
              ) : (
                <li key={m.id} className="flex items-start gap-3 py-3 text-sm">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{kindIcon(m.kind)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{m.title}</p>
                    <p className="truncate text-xs text-muted">
                      {m.kind === "FILE" ? m.fileLabel : m.kind === "LINK" ? m.url : "Instructions"}
                      {m.note && ` · ${m.note}`}
                    </p>
                    <p className={`mt-0.5 inline-flex items-center gap-1 text-xs ${m.released ? "text-emerald-700" : "text-amber-800"}`}>
                      {!m.released && <LockIcon className="h-3 w-3" />}
                      {m.released ? "Guests can see this" : m.opens}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => setEditing(m.id)} disabled={busy} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page disabled:opacity-50">
                        <PencilIcon className="h-3.5 w-3.5" /> Edit
                      </button>
                      {m.kind === "FILE" && (
                        <a href={`/api/organizer/events/${eventId}/materials/${m.id}/file`} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page">
                          Open file
                        </a>
                      )}
                      <button type="button" aria-label="Move up" onClick={() => move(i, -1)} disabled={busy || i === 0} className="rounded-lg p-1 text-muted ring-1 ring-line hover:bg-page disabled:opacity-30">
                        <ChevronLeftIcon className="h-3.5 w-3.5 rotate-90" />
                      </button>
                      <button type="button" aria-label="Move down" onClick={() => move(i, 1)} disabled={busy || i === items.length - 1} className="rounded-lg p-1 text-muted ring-1 ring-line hover:bg-page disabled:opacity-30">
                        <ChevronRightIcon className="h-3.5 w-3.5 rotate-90" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${m.title}`}
                        disabled={busy}
                        onClick={() => confirm(`Remove “${m.title}”? Guests won't see it any more.`) && call("DELETE", undefined, `?itemId=${m.id}`)}
                        className="ml-auto p-1 text-muted hover:text-red-600 disabled:opacity-50"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
        {editing === "new" && (
          <div className="mt-4">
            <MaterialForm
              eventId={eventId}
              filesEnabled={filesEnabled}
              maxBytes={maxBytes}
              busy={busy}
              error={error}
              onCancel={items.length ? () => (setEditing(null), setError("")) : undefined}
              onSave={async (data) => (await call("POST", data)) && setEditing(null)}
              setBusy={setBusy}
              setError={setError}
            />
          </div>
        )}
      </section>
    </div>
  );
}

type SaveData = {
  kind: Kind;
  title: string;
  note: string | null;
  url: string | null;
  text: string | null;
  filePath?: string;
  fileName?: string;
  release: Release;
  releaseAt: string | null;
};

function MaterialForm({
  eventId,
  item,
  filesEnabled,
  maxBytes,
  busy,
  error,
  onCancel,
  onSave,
  setBusy,
  setError,
}: {
  eventId: string;
  item?: MaterialView;
  filesEnabled: boolean;
  maxBytes: number;
  busy: boolean;
  error: string;
  onCancel?: () => void;
  onSave: (data: SaveData) => Promise<unknown>;
  setBusy: (b: boolean) => void;
  setError: (s: string) => void;
}) {
  const [kind, setKind] = useState<Kind>(item?.kind ?? (filesEnabled ? "FILE" : "LINK"));
  const [title, setTitle] = useState(item?.title ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [text, setText] = useState(item?.text ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [release, setRelease] = useState<Release>(item?.release ?? "NOW");
  const [releaseAt, setReleaseAt] = useState(toLagos(item?.releaseAt ?? null));
  const [progress, setProgress] = useState<number | null>(null);
  const maxMb = Math.round(maxBytes / 1024 / 1024);

  function pick(f: File | null) {
    setError("");
    if (!f) return setFile(null);
    if (!fileTypeOf(f.name)) return setError("That type of file isn't allowed. Use PDF, PowerPoint, Word, Excel or an image.");
    if (f.size > maxBytes) return setError(`That file is ${formatBytes(f.size)}. Files can be up to ${maxMb} MB.`);
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]*$/, "").slice(0, 120));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let uploaded: { filePath: string; fileName: string } | null = null;
    if (kind === "FILE" && !item && !file) return setError("Choose a file");
    if (kind === "FILE" && file) {
      const type = fileTypeOf(file.name)!;
      setBusy(true);
      setProgress(0);
      try {
        const blob = await upload(materialFolder(eventId) + safeFileName(file.name), file, {
          access: "private",
          handleUploadUrl: `/api/organizer/events/${eventId}/materials/upload`,
          contentType: type.mime,
          multipart: file.size > 8 * 1024 * 1024,
          onUploadProgress: (p) => setProgress(Math.round(p.percentage)),
        });
        uploaded = { filePath: blob.pathname, fileName: file.name };
      } catch (err) {
        setBusy(false);
        setProgress(null);
        return setError(err instanceof Error && err.message ? `The upload didn't work: ${err.message}` : "The upload didn't work. Please try again.");
      }
      setProgress(null);
      setBusy(false);
    }
    await onSave({
      kind,
      title,
      note: note || null,
      url: kind === "LINK" ? url : null,
      text: kind === "NOTE" ? text : null,
      ...(uploaded ?? {}),
      release,
      releaseAt: release === "AT" && releaseAt ? fromLagos(releaseAt) : null,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-page p-4 ring-1 ring-line">
      {!item && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-line" role="radiogroup" aria-label="What are you adding?">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              role="radio"
              aria-checked={kind === k.value}
              onClick={() => setKind(k.value)}
              className={`rounded-lg py-1.5 text-sm font-semibold ${kind === k.value ? "bg-ink text-page" : "text-muted"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}
      {!item && <p className="text-xs text-muted">{KINDS.find((k) => k.value === kind)!.hint}</p>}

      {kind === "FILE" &&
        (filesEnabled ? (
          <label className="block text-sm font-semibold">
            {item ? "Replace the file" : "File"} <span className="font-normal text-muted">(PDF, PowerPoint, Word, Excel or image, up to {maxMb} MB)</span>
            {item?.fileName && !file && <span className="mt-1 block text-xs font-normal text-muted">Now: {item.fileName} · {item.fileLabel}</span>}
            <input
              type="file"
              accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.gif"
              onChange={(e) => pick(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold file:ring-1 file:ring-line"
            />
          </label>
        ) : (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">File uploads aren&apos;t switched on yet. You can add links and instructions.</p>
        ))}

      <label className="block text-sm font-semibold">
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} placeholder={kind === "NOTE" ? "e.g. Before you join" : "e.g. Meeting slides"} className="input mt-1" />
      </label>
      {kind === "LINK" && (
        <label className="block text-sm font-semibold">
          Link
          <input value={url} onChange={(e) => setUrl(e.target.value)} required type="url" inputMode="url" maxLength={1000} placeholder="https://" className="input mt-1" />
        </label>
      )}
      {kind === "NOTE" && (
        <label className="block text-sm font-semibold">
          Instructions
          <textarea value={text} onChange={(e) => setText(e.target.value)} required rows={5} maxLength={5000} className="input mt-1" />
        </label>
      )}
      <label className="block text-sm font-semibold">
        Note <span className="font-normal text-muted">(optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="A short line under the title" className="input mt-1" />
      </label>

      <fieldset>
        <legend className="text-sm font-semibold">When can guests see it?</legend>
        <div className="mt-1 space-y-1.5 text-sm">
          {(
            [
              ["NOW", "Straight after they register"],
              ["AT", "At a time I choose"],
              ["AFTER_END", "After the event ends"],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex items-center gap-2">
              <input type="radio" name={`release-${item?.id ?? "new"}`} checked={release === v} onChange={() => setRelease(v)} />
              {label}
            </label>
          ))}
        </div>
        {release === "AT" && (
          <input type="datetime-local" value={releaseAt} onChange={(e) => setReleaseAt(e.target.value)} required className="input mt-2 max-w-xs" aria-label="Release time (Nigerian time)" />
        )}
        {release !== "NOW" && <p className="mt-1 text-xs text-muted">Until then, guests see the title and when it opens, not what&apos;s inside.</p>}
      </fieldset>

      {progress !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-white ring-1 ring-line" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy || (kind === "FILE" && !filesEnabled)} className="btn-primary">
          {progress !== null ? `Uploading ${progress}%` : busy ? "Saving…" : item ? "Save" : "Add"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
