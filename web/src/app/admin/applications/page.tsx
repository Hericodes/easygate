import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { money, timeAgo } from "@/lib/format";
import { ROLE_LABEL, isOrganizer } from "@/lib/auth";
import { VERIFY_CHECKLIST } from "@/lib/organizer-verification";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import ReviewButtons from "@/components/ReviewButtons";
import VerifyOrganizerButton from "@/components/VerifyOrganizerButton";
import { BadgeCheckIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/**
 * Organizers. Anyone can host (open hosting), so there's nothing to approve: admins verify organizers instead,
 * which lets their events skip review and is required before they're paid. Those with a payout request waiting
 * come first. Applications sent before open hosting that are still waiting can be approved or rejected as before.
 */
export default async function OrganizersPage() {
  await requireAdmin("/admin/applications");
  const [waiting, organizers] = await Promise.all([
    prisma.organizerApplication.findMany({
      where: { status: "PENDING" },
      include: { user: { select: { name: true, email: true, role: true, avatarUrl: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "ORGANIZER" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        createdAt: true,
        organizerVerifiedAt: true,
        verificationRequestedAt: true,
        payoutAccount: { select: { accountName: true, bankName: true } },
        applications: { where: { status: "APPROVED" }, orderBy: { reviewedAt: "desc" }, take: 1 },
        _count: { select: { events: true } },
        payouts: { where: { kind: "WITHDRAWAL", status: "PENDING" }, select: { amountKobo: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
  ]);

  // Unverified with a payout waiting or who asked to be verified, then other unverified, then verified.
  const rank = (o: (typeof organizers)[number]) =>
    o.organizerVerifiedAt ? 2 : o.payouts.length || o.verificationRequestedAt ? 0 : 1;
  const sorted = [...organizers].sort((a, b) => rank(a) - rank(b));
  const unverified = organizers.filter((o) => !o.organizerVerifiedAt).length;

  if (waiting.length === 0 && organizers.length === 0) {
    return (
      <EmptyState
        icon={<BadgeCheckIcon className="h-7 w-7" />}
        title="No organizers yet"
        text="Anyone can start hosting. Organizers appear here so you can verify them."
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Anyone can host. Verify an organizer once you&apos;ve checked who they are: their events then go live without
        review, and they can be paid. {VERIFY_CHECKLIST}
        {unverified > 0 && <span className="font-semibold text-ink"> {unverified} not verified yet.</span>}
      </p>

      {waiting.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-bold">Applications from before open hosting</h2>
          <ul className="space-y-3">
            {waiting.map((a) => (
              <li key={a.id} className="card flex flex-wrap gap-4 p-4 sm:p-5">
                <Avatar name={a.user.name} src={a.user.avatarUrl} />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-lg font-extrabold text-ink">{a.orgName}</p>
                  <p className="text-sm text-muted">
                    {a.user.name} · {a.user.email} · {a.phone}
                    {a.socialHandle && ` · ${a.socialHandle}`}
                  </p>
                  <p className="text-sm text-ink">
                    <span className="text-muted">Plans to host: </span>
                    {a.eventTypes}
                  </p>
                  {isOrganizer(a.user) && (
                    <p className="text-sm font-medium text-primary">
                      Already has {ROLE_LABEL[a.user.role]} access. Approving won&apos;t change their role.
                    </p>
                  )}
                  <p className="text-xs text-muted">Applied {timeAgo(a.createdAt)} · approving lets them host (not verified)</p>
                </div>
                <ReviewButtons id={a.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-bold">Organizers</h2>
        <ul className="space-y-3">
          {sorted.map((o) => {
            const details = o.applications[0];
            const phone = details?.phone ?? o.phone;
            const requested = o.payouts.reduce((n, p) => n + p.amountKobo, 0);
            return (
              <li key={o.id} className="card flex flex-wrap gap-4 p-4 sm:p-5">
                <Avatar name={o.name} src={o.avatarUrl} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/organizers/${o.id}`} className="text-lg font-extrabold text-ink hover:text-brand-600">
                      {details?.orgName ?? o.name}
                    </Link>
                    {o.organizerVerifiedAt ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <BadgeCheckIcon className="h-3.5 w-3.5" /> Verified
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">Not verified</span>
                    )}
                    {!o.organizerVerifiedAt && o.verificationRequestedAt && (
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                        Asked to be verified {timeAgo(o.verificationRequestedAt)}
                      </span>
                    )}
                    {requested > 0 && (
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                        Payout requested: {money(requested)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted">
                    {o.name} · {o.email}
                    {phone && ` · ${phone}`}
                    {details?.socialHandle && ` · ${details.socialHandle}`}
                  </p>
                  {details && (
                    <p className="text-sm text-ink">
                      <span className="text-muted">Hosts: </span>
                      {details.eventTypes}
                    </p>
                  )}
                  {details?.message && <p className="rounded-xl bg-page px-3 py-2 text-sm text-ink/80 ring-1 ring-line">“{details.message}”</p>}
                  <p className="text-sm text-muted">
                    Bank account:{" "}
                    {o.payoutAccount ? (
                      <span className="font-semibold text-ink">
                        {o.payoutAccount.accountName} · {o.payoutAccount.bankName}
                      </span>
                    ) : (
                      "not added yet"
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    {o._count.events} event{o._count.events === 1 ? "" : "s"} · started hosting {timeAgo(details?.reviewedAt ?? o.createdAt)}
                    {o.organizerVerifiedAt && ` · verified ${timeAgo(o.organizerVerifiedAt)}`}
                  </p>
                </div>
                <VerifyOrganizerButton userId={o.id} name={o.name} verified={Boolean(o.organizerVerifiedAt)} checklist={VERIFY_CHECKLIST} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
