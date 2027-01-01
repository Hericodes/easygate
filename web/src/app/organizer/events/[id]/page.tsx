import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import { eventDate, hasEnded, money, naira } from "@/lib/format";
import { campusInfo } from "@/lib/campus";
import { dailySales } from "@/lib/analytics";
import EventCover from "@/components/EventCover";
import EventStatusChip from "@/components/EventStatusChip";
import SalesChart from "@/components/SalesChart";
import StatTile from "@/components/StatTile";
import PayEventFeeButton from "@/components/PayEventFeeButton";
import { guestLimit, hostingFeeKobo } from "@/lib/pricing";
import { feePaidKobo } from "@/lib/activation";
import { registrationState } from "@/lib/guests";
import { publishesWithoutReview } from "@/lib/auth";
import { buyerPrice } from "@/lib/pricing";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  KeyIcon,
  LinkIcon,
  LockIcon,
  PencilIcon,
  ScanIcon,
  SettingsIcon,
  ShieldCheckIcon,
  TagIcon,
  TicketIcon,
  TrendingUpIcon,
  UsersIcon,
} from "@/components/icons";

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
  const online = event.access !== "PUBLIC";
  const [guestCount, invitesOut, accessCodes, feeAlreadyPaid, materialCount] = online
    ? await Promise.all([
        prisma.registration.count({ where: { eventId: id, status: "CONFIRMED" } }),
        prisma.eventInvite.count({ where: { eventId: id, kind: "PERSONAL", status: "ACTIVE" } }),
        prisma.accessCode.count({ where: { eventId: id, active: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }),
        feePaidKobo(id),
        prisma.eventMaterial.count({ where: { eventId: id } }),
      ])
    : [0, 0, 0, await feePaidKobo(id), 0];
  // What the organizer still has to pay before the event goes to review (N500 public, by guest limit online).
  const feeDue = Math.max(0, hostingFeeKobo(event.access, event.ticketTypes) - feeAlreadyPaid);
  const [ticketCount, checkedIn, paid, refunds, days, staffCount, linkCount, fromLinks, activeCodes] = await Promise.all([
    prisma.ticket.count({ where: { eventId: id, voidedAt: null } }),
    prisma.ticket.count({ where: { eventId: id, voidedAt: null, checkedInAt: { not: null } } }),
    prisma.order.aggregate({ where: { eventId: id, status: "PAID" }, _sum: { amountKobo: true, feeKobo: true }, _count: true }),
    prisma.order.count({ where: { eventId: id, status: { in: ["REFUND_PENDING", "REFUNDED"] } } }),
    dailySales(id),
    prisma.eventStaff.count({ where: { eventId: id } }),
    prisma.trackingLink.count({ where: { eventId: id } }),
    prisma.order.aggregate({ where: { eventId: id, status: "PAID", source: { not: null } }, _sum: { quantity: true } }).then((r) => r._sum.quantity ?? 0),
    prisma.promoCode.count({ where: { eventId: id, active: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }),
  ]);
  const gross = paid._sum.amountKobo ?? 0;
  const earnings = gross - (paid._sum.feeKobo ?? 0);
  const ended = hasEnded(event);
  const cancelled = Boolean(event.cancelledAt);
  const open = !cancelled && !ended;
  const hasPaidTickets = event.ticketTypes.some((t) => t.priceKobo > 0);
  const tool = (path: string) => `/organizer/events/${id}/${path}`;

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
              {eventDate(event.startsAt)} · {online ? "Online" : `${event.venue}, ${campusInfo(event.campus).short}`}
            </p>
            {online && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-ink ring-1 ring-line">
                {event.access === "PRIVATE" ? <LockIcon className="h-3.5 w-3.5" /> : <KeyIcon className="h-3.5 w-3.5" />}
                {event.access === "PRIVATE" ? `Private · ${event.linkMode === "SHARED" ? "shared link" : "personal invite links"}` : "Public + code"}
              </p>
            )}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Link href={`/events/${event.slug}`} className="btn-ghost flex-1 sm:flex-none">{event.access === "PRIVATE" ? "Preview page" : "View page"}</Link>
            {!cancelled && !ended && (
              <Link href={`/organizer/events/${id}/edit`} className="btn-ghost flex-1 sm:flex-none">
                <PencilIcon className="h-4 w-4" /> Edit
              </Link>
            )}
            {!cancelled && !online && (
              <Link href={`/organizer/events/${id}/scan`} className="btn-primary flex-1 sm:flex-none">
                <ScanIcon className="h-4 w-4" /> Scan tickets
              </Link>
            )}
          </div>
        </section>
        {saved && (
          <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
            <span className="font-bold">Saved. </span>
            {event.status === "PENDING"
              ? "It's back with an admin for review."
              : online
                ? "Guests see the changes on their guest page."
                : "If you changed the date, time or venue, ticket holders have been emailed."}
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
            {online && " Raising the guest limit? Open Edit and save your changes again."}
          </p>
        )}
        {event.status === "UNPAID" && !cancelled && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <p className="min-w-0 flex-1">
              <span className="font-bold">{fee === "failed" ? "The payment didn't go through. " : "One step left. "}</span>
              {online
                ? `Hosting this event costs ${naira(feeDue)} (up to ${guestLimit(event.ticketTypes).toLocaleString()} guests). `
                : `Free events cost ${naira(feeDue)} to submit. `}
              {liveAfterFee
                ? "After you pay, your event goes live."
                : "After you pay, an admin reviews your event; if it isn't approved you can fix it and resubmit without paying again."}
            </p>
            <PayEventFeeButton eventId={id} label={`Pay ${naira(feeDue)} and submit`} />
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

      {online ? (
        <OnlineTools
          id={id}
          access={event.access}
          linkMode={event.linkMode}
          open={open}
          guests={guestCount}
          limit={guestLimit(event.ticketTypes)}
          invitesOut={invitesOut}
          activeCodes={accessCodes}
          materials={materialCount}
          registration={registrationState(event, event.ticketTypes)}
          closesAt={event.registrationClosesAt}
          earningsKobo={hasPaidTickets ? earnings : null}
        />
      ) : (
      <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile label="Tickets sold" value={ticketCount.toLocaleString()} icon={<TicketIcon className="h-5 w-5" />} />
        <StatTile
          label="Checked in"
          value={checkedIn.toLocaleString()}
          hint={`of ${ticketCount.toLocaleString()} tickets`}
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

      <section aria-label="Event tools" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ToolCard
          href={tool("attendees")}
          icon={<UsersIcon className="h-5 w-5" />}
          title="Attendees"
          summary={ticketCount ? `${ticketCount.toLocaleString()} ${ticketCount === 1 ? "ticket" : "tickets"} · ${checkedIn.toLocaleString()} checked in` : "No tickets yet"}
        />
        <ToolCard
          href={tool("links")}
          icon={<LinkIcon className="h-5 w-5" />}
          title="Share links"
          summary={linkCount ? `${linkCount} ${linkCount === 1 ? "link" : "links"} · ${fromLinks.toLocaleString()} tickets from them` : "See where your buyers come from"}
        />
        {open && hasPaidTickets && (
          <ToolCard
            href={tool("promo")}
            icon={<TagIcon className="h-5 w-5" />}
            title="Promo codes"
            summary={activeCodes ? `${activeCodes} active` : "Give buyers a discount"}
          />
        )}
        {!cancelled && (
          <ToolCard
            href={tool("staff")}
            icon={<ShieldCheckIcon className="h-5 w-5" />}
            title="Door staff"
            summary={staffCount ? `${staffCount} ${staffCount === 1 ? "person" : "people"} can scan tickets` : "Add friends to scan at the gate"}
          />
        )}
        {open && <ToolCard href={tool("settings")} icon={<SettingsIcon className="h-5 w-5" />} title="Edit or cancel" summary="Change details, or call the event off" />}
      </section>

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
          <p className="mt-2 text-sm text-muted">No sales yet. Share your event link to get going.</p>
        )}
      </section>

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
      </>
      )}
    </div>
  );
}

const REGISTRATION_LABEL = { open: "Open", closed: "Closed", full: "Full", cancelled: "Cancelled", ended: "Ended" } as const;

/** A private or code-only event: guests instead of tickets, and its own tools. */
function OnlineTools({
  id,
  access,
  linkMode,
  open,
  guests,
  limit,
  invitesOut,
  activeCodes,
  materials,
  registration,
  closesAt,
  earningsKobo,
}: {
  id: string;
  access: string;
  linkMode: string | null;
  open: boolean;
  guests: number;
  limit: number;
  invitesOut: number;
  activeCodes: number;
  materials: number;
  registration: keyof typeof REGISTRATION_LABEL;
  closesAt: Date | null;
  /** What the organizer has earned; null when places are free. */
  earningsKobo: number | null;
}) {
  const tool = (path: string) => `/organizer/events/${id}/${path}`;
  const accessSummary =
    access === "CODE"
      ? activeCodes
        ? `${activeCodes} active ${activeCodes === 1 ? "code" : "codes"}`
        : "Make a code so people can register"
      : linkMode === "SHARED"
        ? "Copy, replace or switch off the shared link"
        : invitesOut
          ? `${invitesOut} ${invitesOut === 1 ? "invite" : "invites"} not used yet`
          : "Invite guests by email";
  return (
    <>
      <div className={`grid grid-cols-2 gap-3 lg:gap-4 ${earningsKobo === null ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
        <StatTile label="Registered" value={guests.toLocaleString()} hint={`of ${limit.toLocaleString()} places`} icon={<UsersIcon className="h-5 w-5" />} />
        <StatTile label="Places left" value={Math.max(0, limit - guests).toLocaleString()} icon={<TicketIcon className="h-5 w-5" />} delay={70} />
        <StatTile
          className={earningsKobo === null ? "col-span-2 lg:col-span-1" : undefined}
          label="Registration"
          value={REGISTRATION_LABEL[registration]}
          hint={registration === "open" && closesAt ? `closes ${eventDate(closesAt)}` : undefined}
          icon={<GlobeIcon className="h-5 w-5" />}
          delay={140}
        />
        {earningsKobo !== null && (
          <StatTile label="Your earnings" value={money(earningsKobo)} hint="the full price of every place sold" icon={<TrendingUpIcon className="h-5 w-5" />} delay={210} />
        )}
      </div>
      <section aria-label="Event tools" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ToolCard
          href={tool("guests")}
          icon={<UsersIcon className="h-5 w-5" />}
          title="Guests"
          summary={guests ? `${guests.toLocaleString()} registered · search, remove, export` : "No one has registered yet"}
        />
        {open && (
          <ToolCard
            href={tool("access")}
            icon={access === "CODE" ? <KeyIcon className="h-5 w-5" /> : <LinkIcon className="h-5 w-5" />}
            title={access === "CODE" ? "Access codes" : "Invite links"}
            summary={accessSummary}
          />
        )}
        <ToolCard
          href={tool("materials")}
          icon={<FileTextIcon className="h-5 w-5" />}
          title="Guest materials"
          summary={materials ? `${materials} ${materials === 1 ? "item" : "items"} · slides, links, instructions` : "Share slides, links and instructions"}
        />
        <ToolCard href={tool("guest-preview")} icon={<EyeIcon className="h-5 w-5" />} title="Preview guest page" summary="See what registered guests see" />
        {open && <ToolCard href={tool("settings")} icon={<SettingsIcon className="h-5 w-5" />} title="Edit or cancel" summary="Change details, or call the event off" />}
      </section>
    </>
  );
}

/** One of the event's tools: a big, tappable card with a one-line summary, opening the tool's own page. */
function ToolCard({ href, icon, title, summary }: { href: string; icon: React.ReactNode; title: string; summary: string }) {
  return (
    <Link href={href} className="card group flex items-center gap-3.5 p-4 transition-colors hover:bg-brand-50/50">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-ink">{title}</span>
        <span className="block text-sm leading-snug text-muted">{summary}</span>
      </span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#c9bba6] transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
    </Link>
  );
}
