import type { GuestMaterialView } from "@/lib/materials";
import { DownloadIcon, FileTextIcon, LinkIcon, LockIcon } from "./icons";

/**
 * The guest page's materials. Unreleased items arrive without their contents (the server leaves them out),
 * so all that shows is the title and when it opens. `fileHref` builds the download link (guest or organizer).
 */
export default function GuestMaterials({ items, fileHref }: { items: GuestMaterialView[]; fileHref: (id: string) => string }) {
  if (!items.length) return null;
  return (
    <section className="mt-6">
      <h2 className="text-xl font-medium">From the organizer</h2>
      <ul className="mt-3 space-y-2">
        {items.map((m) => (
          <li key={m.id} className={`card p-4 ${m.released ? "" : "bg-page"}`}>
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg ${m.released ? "bg-brand-50 text-brand-700" : "bg-sand text-muted"}`}>
                {!m.released ? <LockIcon className="h-4 w-4" /> : m.kind === "LINK" ? <LinkIcon className="h-4 w-4" /> : <FileTextIcon className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{m.title}</p>
                {m.note && <p className="text-sm text-muted">{m.note}</p>}
                {!m.released ? (
                  <p className="mt-0.5 text-xs font-semibold text-amber-800">{m.opens}</p>
                ) : m.kind === "NOTE" ? (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink/85">{m.text}</p>
                ) : m.kind === "LINK" ? (
                  <a href={m.url} target="_blank" rel="noopener noreferrer" className="btn-ghost mt-2 h-9 px-3 text-sm">
                    <LinkIcon className="h-4 w-4" /> Open link
                  </a>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <a href={fileHref(m.id)} target="_blank" rel="noopener noreferrer" className="btn-ghost h-9 px-3 text-sm">
                      <DownloadIcon className="h-4 w-4" /> Download
                    </a>
                    <span className="text-xs text-muted">{m.fileLabel}</span>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
