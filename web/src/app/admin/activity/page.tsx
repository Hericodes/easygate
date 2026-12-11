import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { eventDate } from "@/lib/format";
import AdminSearch from "@/components/AdminSearch";
import EmptyState from "@/components/EmptyState";
import { HistoryIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const KINDS = [
  ["ALL", "Everything"],
  ["EVENT", "Events"],
  ["APPLICATION", "Organizers"],
  ["USER", "Roles & accounts"],
  ["ORDER", "Refunds"],
  ["PAYOUT", "Payouts"],
  ["TICKET", "Transfers"],
  ["SUPPORT", "Help"],
] as const;

/** The admin action log: who approved, rejected, refunded, changed a role or recorded a payout, and when. */
export default async function AdminActivity({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  await requireAdmin("/admin/activity");
  const sp = await searchParams;
  const kind = KINDS.some(([k]) => k === sp.kind) ? sp.kind! : "ALL";
  const q = sp.q?.trim() || undefined;
  const where: Prisma.AuditLogWhereInput = {
    ...(kind === "ALL" ? {} : { targetType: kind }),
    ...(q
      ? {
          OR: [
            { summary: { contains: q, mode: "insensitive" } },
            { actor: { name: { contains: q, mode: "insensitive" } } },
            { actor: { email: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const entries = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { actor: { select: { name: true, email: true, role: true } } },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {KINDS.map(([value, label]) => (
            <Link
              key={value}
              href={`/admin/activity?kind=${value}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${
                kind === value ? "bg-ink text-white ring-ink" : "bg-white text-muted ring-line hover:text-ink"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
        <AdminSearch action="/admin/activity" q={q} placeholder="Search actions or people" hidden={{ kind }} />
      </div>

      {entries.length === 0 ? (
        <EmptyState icon={<HistoryIcon className="h-7 w-7" />} title="Nothing recorded yet" text="Approvals, refunds, role changes and payouts are logged here." />
      ) : (
        <ol className="card divide-y divide-line overflow-hidden">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <time dateTime={e.createdAt.toISOString()} className="w-36 shrink-0 text-xs tabular-nums text-muted">
                {eventDate(e.createdAt)}
              </time>
              <p className="min-w-0 flex-1 text-sm text-ink">{e.summary}</p>
              <p className="text-xs text-muted">{e.actor ? `${e.actor.name} · ${e.actor.email}` : "System"}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-muted">Showing the latest 200. Entries can&apos;t be edited or deleted from the site.</p>
    </div>
  );
}
