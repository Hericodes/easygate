import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { isSuperAdmin } from "@/lib/auth";
import AdminNav from "@/components/AdminNav";
import { ShieldCheckIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const [pendingEvents, pendingApplications, openHelp, refundsToRetry, payoutRequests] = await Promise.all([
    prisma.event.count({ where: { status: "PENDING" } }),
    // Organizers needing an admin: applications from before open hosting, and unverified ones who asked to be
    // verified or are waiting for a payout.
    Promise.all([
      prisma.organizerApplication.count({ where: { status: "PENDING" } }),
      prisma.user.count({
        where: {
          role: "ORGANIZER",
          organizerVerifiedAt: null,
          OR: [{ verificationRequestedAt: { not: null } }, { payouts: { some: { kind: "WITHDRAWAL", status: "PENDING" } } }],
        },
      }),
    ]).then(([a, b]) => a + b),
    prisma.supportRequest.count({ where: { status: "OPEN" } }),
    prisma.order.count({ where: { status: "REFUND_PENDING", refundRequestedAt: null } }),
    prisma.payout.count({ where: { kind: "WITHDRAWAL", status: "PENDING" } }),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="primary-gradient grid h-11 w-11 place-items-center rounded-2xl text-white">
          <ShieldCheckIcon className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-extrabold leading-tight">Admin</h1>
          <p className="text-sm text-muted">
            Signed in as {user.name} · {isSuperAdmin(user) ? "Super admin" : "Admin"}
          </p>
        </div>
      </div>
      <AdminNav
        pendingEvents={pendingEvents}
        pendingApplications={pendingApplications}
        openHelp={openHelp}
        refundsToRetry={refundsToRetry}
        payoutRequests={payoutRequests}
      />
      {children}
    </div>
  );
}
