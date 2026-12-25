import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import { eventDate, hasEnded, money, naira } from "@/lib/format";
import { campusInfo } from "@/lib/campus";
import { siteUrl } from "@/lib/site";
import { dailySales } from "@/lib/analytics";
import CancelEventPanel from "@/components/CancelEventPanel";
import EventCover from "@/components/EventCover";
import EventStatusChip from "@/components/EventStatusChip";
import SalesChart from "@/components/SalesChart";
import StaffPanel from "@/components/StaffPanel";
import StatTile from "@/components/StatTile";
import PayEventFeeButton from "@/components/PayEventFeeButton";
import { FREE_EVENT_FEE_KOBO } from "@/lib/pricing";
import { publishesWithoutReview } from "@/lib/auth";
import { buyerPrice } from "@/lib/pricing";
import TrackingLinksPanel from "@/components/TrackingLinksPanel";
import PromoCodesPanel from "@/components/PromoCodesPanel";
import { promoCodesWithUsage } from "@/lib/promo";
import { BanknoteIcon, CheckIcon, ChevronLeftIcon, PencilIcon, ScanIcon, TicketIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function ManageEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; fee?: string }>;
}) {
  const { id } = await params;
  const { saved, fee } = await searchParams;
  const { event } = await requireOwnEvent(id);
  // A verified organizer's event goes live once the free-event fee is paid; others go to review.
  const owner = await prisma.user.findUnique({ where: { id: event.organizerId }, select: { role: true, organizerVerifiedAt: true } });
  const liveAfterFee = publishesWithoutReview(owner);
  const [tickets, paid, refunds, days, staff, links, linkSales, promoCodes] = await Promise.all([
    prisma.ticket.findMany({
      where: { eventId: id },
      include: { user: { select: { name: true, email: true } }, ticketType: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.order.aggregate({ where: { eventId: id, status: "PAID" }, _sum: { amountKobo: true, feeKobo: true }, _count: true }),
    prisma.order.count({ where: { eventId: id, status: { in: ["REFUND_PENDING", "REFUNDED"] } } }),
    dailySales(id),
    prisma.eventStaff.findMany({ where: { eventId: id }, orderBy: { createdAt: "asc" }, select: { id: true, user: { select: { id: true, name: true, email: true } } } }),
    prisma.trackingLink.findMany({ where: { eventId: id }, orderBy: { createdAt: "asc" } }),
    prisma.order.groupBy({
      by: ["source"],
      where: { eventId: id, status: "PAID", source: { not: null } },
      _sum: { quantity: true, amountKobo: true, feeKobo: true },
      _count: true,
    }),
    promoCodesWithUsage(id),
  ]);
  const valid = tickets.filter((t) => !t.voidedAt);
  const checkedIn = valid.filter((t) => t.checkedInAt).length;
  const gross = paid._sum.amountKobo ?? 0;
  const earnings = gross - (paid._sum.feeKobo ?? 0);
  const ended = hasEnded(event);
  const cancelled = Boolean(event.cancelledAt);
  const bySource = new Map(linkSales.map((s) => [s.source, s]));
  const fromLinks = linkSales.reduce((n, s) => n + (s._sum.quantity ?? 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/organizer" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> Dashboard
        </Link>
        <section className="card flex flex-wrap items-center gap-4 p-3 sm:p-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl">
            <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="sm" showTitle={false} />
          </div>
          <div className="min-w-0 flex-1">
            <EventStatusChip status={event.status} ended={ended} cancelled={cancelled} />
            <h1 className="mt-1 text-xl font-extrabold leading-tight sm:text-2xl">{event.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {eventDate(event.startsAt)} · {event.venue}, {campusInfo(event.campus).short}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Link href={`/events/${event.slug}`} className="btn-ghost flex-1 sm:flex-none">View page</Link>
            {!cancelled && !ended && (
              <Link href={`/organizer/events/${id}/edit`} className="btn-ghost flex-1 sm:flex-none">
                <PencilIcon className="h-4 w-4" /> Edit
              </Link>
            )}
            {!cancelled && (
              <Link href={`/organizer/events/${id}/scan`} className="btn-primary flex-1 sm:flex-none">
                <ScanIcon className="h-4 w-4" /> Scan tickets
              </Link>
            )}
          </div>
        </section>
        {saved && (
          <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
            <span className="font-bold">Saved. </span>
            {event.status === "PENDING" ? "It's back with an admin for review." : "If you changed the date, time or venue, ticket holders have been emailed."}
          </p>
        )}
        {cancelled && (
          <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
            <span className="font-bold">Cancelled. </span>
            {event.cancelReason} · {refunds.toLocaleString()} order{refunds === 1 ? "" : "s"} refunded or being refunded.
          </p>
        )}
        {fee === "paid" && event.status !== "UNPAID" && (
          <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
            <span className="font-bold">Payment received. </span>
            {event.status === "APPROVED" ? "Your event is live." : "Your event has been sent for review."}
          </p>
        )}
        {event.status === "UNPAID" && !cancelled && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <p className="min-w-0 flex-1">
              <span className="font-bold">{fee === "failed" ? "The payment didn't go through. " : "One step left. "}</span>
              Free events cost {naira(FREE_EVENT_FEE_KOBO)} to submit.{" "}
              {liveAfterFee
                ? "After you pay, your event goes live."
                : "After you pay, an admin reviews your event; if it isn't approved you can fix it and resubmit without paying again."}
            </p>
            <PayEventFeeButton eventId={id} label={`Pay ${naira(FREE_EVENT_FEE_KOBO)} and submit`} />
          </div>
        )}
        {event.status === "PENDING" && (
          <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <span className="font-bold">Waiting for review. </span>
            A Look4Event admin checks every new event before students can see it. You&apos;ll get an email when it&apos;s live.
          </p>
        )}
        {event.status === "REJECTED" && (
          <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
            <span className="font-bold">Not approved. </span>
            {event.reviewNote ?? "Contact the Look4Event team for details."} Fix it with <span className="font-semibold">Edit</span> to send
            it back for review.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile label="Tickets sold" value={valid.length.toLocaleString()} icon={<TicketIcon className="h-5 w-5" />} />
        <StatTile
          label="Checked in"
          value={checkedIn.toLocaleString()}
          hint={`of ${valid.length.toLocaleString()} tickets`}
          icon={<CheckIcon className="h-5 w-5" />}
          delay={70}
        />
        <StatTile label="Paid orders" value={paid._count.toLocaleString()} hint={gross !== earnings ? `buyers paid ${money(gross)} incl. service fees` : undefined} icon={<BanknoteIcon className="h-5 w-5" />} delay={140} />
        <StatTile
          label="Your earnings"
          value={money(earnings)}
          hint="the full price of every ticket sold"
          icon={<TrendingUpIcon className="h-5 w-5" />}
          delay={210}
        />
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">Tickets sold per day</h2>
          {fromLinks > 0 && <p className="text-xs text-muted">{fromLinks.toLocaleString()} came through your share links</p>}
        </div>
        {days.length ? (
          <div className="mt-3">
            <SalesChart days={days} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">No sales yet. Share your event link (or a share link below) to get going.</p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <TrackingLinksPanel
          eventId={id}
          origin={siteUrl()}
          initial={links.map((l) => ({
            ...l,
            orders: bySource.get(l.code)?._count ?? 0,
            tickets: bySource.get(l.code)?._sum.quantity ?? 0,
            revenueKobo: (bySource.get(l.code)?._sum.amountKobo ?? 0) - (bySource.get(l.code)?._sum.feeKobo ?? 0),
          }))}
        />
        <StaffPanel eventId={id} initial={staff} />
      </div>

      {!cancelled && !ended && (
        <PromoCodesPanel
          eventId={id}
          paidTypes={event.ticketTypes.filter((t) => t.priceKobo > 0).map((t) => ({ id: t.id, name: t.name }))}
          initial={promoCodes}
        />
      )}

      <div className="card overflow-hidden">
        <h2 className="border-b border-line p-4 font-bold">Ticket types</h2>
        <table className="w-full text-sm">
          <tbody>
            {event.ticketTypes.map((t) => (
              <tr key={t.id} className="border-b border-line last:border-0">
                <td className="p-4 font-medium">{t.name}</td>
                <td className="p-4">
                  {naira(t.priceKobo)}
                  {t.priceKobo > 0 && <span className="block text-xs text-muted">buyers pay {naira(buyerPrice(t.priceKobo))}</span>}
                </td>
                <td className="p-4 text-right">
                  {t.sold} / {t.quantity} sold
                  {t.held > 0 && <span className="block text-xs text-muted">{t.held} being paid for now</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="border-b border-line p-4 font-bold">Attendees</h2>
        {tickets.length === 0 ? (
          <p className="p-6 text-sm text-muted">No tickets sold yet. Share your event link to get going.</p>
        ) : (
          <>
            <ul className="divide-y divide-line sm:hidden">
              {tickets.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.user.name}</p>
                    <p className="truncate text-xs text-muted">{t.user.email}</p>
                    <p className="mt-1 text-xs text-muted">
                      {t.ticketType.name} · <span className="font-mono">{t.code}</span>
                    </p>
                  </div>
                  <AttendeeStatus checkedIn={Boolean(t.checkedInAt)} voided={Boolean(t.voidedAt)} />
                </li>
              ))}
            </ul>
            <table className="hidden w-full min-w-[560px] text-sm sm:table">
              <thead className="text-left text-xs uppercase text-muted">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Ticket</th>
                  <th className="p-4">Code</th>
                  <th className="p-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="p-4">
                      <p className="font-medium">{t.user.name}</p>
                      <p className="text-xs text-muted">{t.user.email}</p>
                    </td>
                    <td className="p-4">{t.ticketType.name}</td>
                    <td className="p-4 font-mono text-xs">{t.code}</td>
                    <td className="p-4">
                      <AttendeeStatus checkedIn={Boolean(t.checkedInAt)} voided={Boolean(t.voidedAt)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {!cancelled && !ended && <CancelEventPanel eventId={id} paidOrders={paid._count} title={event.title} />}
    </div>
  );
}

function AttendeeStatus({ checkedIn, voided }: { checkedIn: boolean; voided: boolean }) {
  if (voided) return <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Refunded</span>;
  if (checkedIn) return <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Checked in</span>;
  return <span className="shrink-0 rounded-full bg-sand px-2.5 py-1 text-xs font-semibold text-muted">Not yet</span>;
}
