import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { eventDate, timeAgo } from "@/lib/format";
import { SUPPORT_TOPICS } from "@/lib/support";
import EmptyState from "@/components/EmptyState";
import SupportStatusButton from "@/components/SupportStatusButton";
import { HelpIcon, MailIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/** Messages from the Help page. Reply by email; mark done when sorted. */
export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin("/admin/support");
  const status = (await searchParams).status === "CLOSED" ? "CLOSED" : "OPEN";
  const requests = await prisma.supportRequest.findMany({
    where: { status },
    orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
    take: 100,
  });
  const topic = (v: string) => SUPPORT_TOPICS.find((t) => t.value === v)?.label ?? v;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(["OPEN", "CLOSED"] as const).map((s) => (
          <Link
            key={s}
            href={`/admin/support?status=${s}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${
              status === s ? "bg-ink text-white ring-ink" : "bg-white text-muted ring-line hover:text-ink"
            }`}
          >
            {s === "OPEN" ? "Waiting" : "Done"}
          </Link>
        ))}
      </div>
      {requests.length === 0 ? (
        <EmptyState icon={<HelpIcon className="h-7 w-7" />} title={status === "OPEN" ? "No one waiting" : "Nothing here"} text="Messages from the Help page appear here." />
      ) : (
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {topic(r.topic)} · {timeAgo(r.createdAt)}
                  </p>
                  <p className="mt-1 font-bold text-ink">
                    {r.name} · <span className="font-normal text-muted">{r.email}</span>
                  </p>
                  {r.reference && (
                    <p className="text-xs text-muted">
                      Order{" "}
                      <Link href={`/admin/orders?q=${encodeURIComponent(r.reference)}&status=ALL`} className="font-mono text-brand-600 hover:underline">
                        {r.reference}
                      </Link>
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <a href={`mailto:${r.email}?subject=${encodeURIComponent(`Re: your Look4Event help request`)}`} className="btn-ghost h-9 px-3 text-xs">
                    <MailIcon className="h-4 w-4" /> Reply
                  </a>
                  <SupportStatusButton id={r.id} status={r.status} />
                </div>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-ink/85">{r.message}</p>
              {r.closedAt && <p className="mt-2 text-xs text-muted">Done {eventDate(r.closedAt)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
