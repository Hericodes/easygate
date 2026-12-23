import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { categoryMeta, eventDate, hasEnded, money } from "@/lib/format";
import EmptyState from "@/components/EmptyState";
import EventCover from "@/components/EventCover";
import EventStatusChip from "@/components/EventStatusChip";
import StatTile from "@/components/StatTile";
import UnverifiedOrganizerNotice from "@/components/UnverifiedOrganizerNotice";
import { isVerifiedOrganizer } from "@/lib/auth";
import {
  BanknoteIcon,
  CalendarIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  PlusIcon,
  ScanQrIcon,
  TicketIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function OrganizerDashboard() {
  const user = await requireOrganizer();
  const verified = isVerifiedOrganizer(user);
  const me = verified
    ? null
    : await prisma.user.findUnique({ where: { id: user.id }, select: { verificationRequestedAt: true, payoutAccount: { select: { id: true } } } });
  const events = await prisma.event.findMany({
    where: { organizerId: user.id },
    orderBy: { startsAt: "desc" },
    include: {
      ticketTypes: true,
      _count: { select: { tickets: { where: { checkedInAt: { not: null } } } } },
    },
  });
  const revenue = await prisma.order.groupBy({
    by: ["eventId"],
    where: { status: "PAID", event: { organizerId: user.id } },
    _sum: { amountKobo: true, feeKobo: true },
  });
  // The organizer's share: what buyers paid minus Look4Event's service fee.
  const net = (r: (typeof revenue)[number]) => (r._sum.amountKobo ?? 0) - (r._sum.feeKobo ?? 0);
  const revenueBy = new Map(revenue.map((r) => [r.eventId, net(r)]));
  const totalRevenue = revenue.reduce((n, r) => n + net(r), 0);
  const totalSold = events.reduce((n, e) => n + e.ticketTypes.reduce((m, t) => m + t.sold, 0), 0);
  const totalIn = events.reduce((n, e) => n + e._count.tickets, 0);
  const upcoming = events.filter((e) => !hasEnded(e)).length;

  return (
    <div className="space-y-6">
      <section className="border-b border-line pb-7">
        <p className="eyebrow">Organizer dashboard</p>
        <h1 className="mt-2 text-4xl font-medium sm:text-5xl">Welcome back, {user.name}</h1>
        <p className="mt-2 text-muted">
          {upcoming === 1 ? "1 upcoming event" : `${upcoming} upcoming events`}. Here&apos;s how your sales are going.
        </p>
        {me && (
          <div className="mt-4">
            <UnverifiedOrganizerNotice requested={Boolean(me.verificationRequestedAt)} hasBankAccount={Boolean(me.payoutAccount)} />
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Link href="/organizer/events/new" className="btn-primary">
            <PlusIcon className="h-4 w-4" strokeWidth={2.4} /> Create event
          </Link>
          <Link href="/organizer/scan" className="btn-ghost">
            <ScanQrIcon className="h-4 w-4" /> Scan tickets
          </Link>
          <Link href="/organizer/payouts" className="btn-ghost">
            <BanknoteIcon className="h-4 w-4" /> Earnings & payouts
          </Link>
          <Link href={`/organizers/${user.id}`} className="btn-ghost">
            Your public page
          </Link>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile label="Events" value={events.length.toLocaleString()} icon={<CalendarIcon className="h-5 w-5" />} />
        <StatTile label="Tickets sold" value={totalSold.toLocaleString()} icon={<TicketIcon className="h-5 w-5" />} delay={60} />
        <StatTile label="Your earnings" value={money(totalRevenue)} icon={<BanknoteIcon className="h-5 w-5" />} delay={120} />
        <StatTile label="Checked in" value={totalIn.toLocaleString()} icon={<CircleCheckIcon className="h-5 w-5" />} delay={180} />
      </div>

      <section>
        <h2 className="mb-3 text-lg font-extrabold">Your events</h2>
        {events.length === 0 ? (
          <EmptyState
            icon={<CalendarIcon className="h-7 w-7" />}
            title="No events yet"
            text="Create your first event and start selling tickets."
          >
            <Link href="/organizer/events/new" className="btn-primary">
              <PlusIcon className="h-4 w-4" /> Create event
            </Link>
          </EmptyState>
        ) : (
          <div className="card animate-fade-up divide-y divide-line overflow-hidden">
            {events.map((e) => {
              const cat = categoryMeta(e.category);
              const sold = e.ticketTypes.reduce((n, t) => n + t.sold, 0);
              const cap = e.ticketTypes.reduce((n, t) => n + t.quantity, 0);
              const pct = cap ? Math.round((sold / cap) * 100) : 0;
              const ended = hasEnded(e);
              return (
                <Link
                  key={e.id}
                  href={`/organizer/events/${e.id}`}
                  className="group grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 p-4 transition-colors hover:bg-brand-50/50 sm:grid-cols-[auto_1fr_11rem_7rem_auto]"
                >
                  <div className="relative row-span-2 h-14 w-14 overflow-hidden rounded-2xl sm:row-span-1">
                    <EventCover title={e.title} category={e.category} imageUrl={e.imageUrl} size="sm" showTitle={false} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cat.tile}`}>{cat.label}</span>
                      <EventStatusChip status={e.status} ended={ended} cancelled={Boolean(e.cancelledAt)} />
                    </div>
                    <p className="mt-1 line-clamp-2 font-bold text-ink transition-colors group-hover:text-brand-700">{e.title}</p>
                    <p className="text-sm text-muted">
                      {eventDate(e.startsAt)} · {e.venue}
                    </p>
                  </div>
                  <p className="text-right font-bold tabular-nums text-ink sm:col-start-4 sm:row-start-1">
                    {money(revenueBy.get(e.id) ?? 0)}
                  </p>
                  <div className="col-span-2 col-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                    <div className="flex justify-between text-xs text-muted">
                      <span>
                        {sold.toLocaleString()} / {cap.toLocaleString()} sold
                      </span>
                      <span>{e._count.tickets.toLocaleString()} in</span>
                    </div>
                    <div
                      role="meter"
                      aria-label={`${e.title}: ${pct}% sold`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-100"
                    >
                      <div className="animate-grow-x h-full origin-left rounded-full bg-brand-600" style={{ width: `${pct}%`, animationDelay: "300ms" }} />
                    </div>
                  </div>
                  <ChevronRightIcon className="hidden h-5 w-5 text-[#c9bba6] transition group-hover:translate-x-0.5 group-hover:text-brand-600 sm:col-start-5 sm:row-start-1 sm:block" />
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
