import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOrganizer } from "@/lib/organizer";
import { categoryMeta, eventDate, hasEnded, money, naira, soonLabel } from "@/lib/format";
import { balanceFor } from "@/lib/payouts";
import { hostingFeeKobo, MIN_WITHDRAWAL_KOBO } from "@/lib/pricing";
import { shareCaption } from "@/lib/event-share";
import { imageIdFromUrl } from "@/lib/images";
import EventCover from "@/components/EventCover";
import EventStatusChip from "@/components/EventStatusChip";
import PayEventFeeButton from "@/components/PayEventFeeButton";
import ShareButton from "@/components/ShareButton";
import UnverifiedOrganizerNotice from "@/components/UnverifiedOrganizerNotice";
import { isVerifiedOrganizer } from "@/lib/auth";
import {
  AlertIcon,
  BanknoteIcon,
  CalendarIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  ScanQrIcon,
  ShareIcon,
  TicketIcon,
  TrendingUpIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";

const WEEK_MS = 7 * 24 * 3600e3;
const TABS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "review", label: "In review" },
  { key: "past", label: "Past" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** "Today", "Tomorrow", "in 5 days", or "Happening now". */
function whenLabel(e: { startsAt: Date }) {
  if (e.startsAt.getTime() <= Date.now()) return "Happening now";
  const soon = soonLabel(e.startsAt);
  if (soon === "Today" || soon === "Tomorrow") return soon;
  return `in ${Math.max(2, Math.ceil((e.startsAt.getTime() - Date.now()) / 864e5))} days`;
}

/**
 * The organizer's home: what needs doing, the next event, money and this week, then their events by stage.
 * Each event's own tools (attendees, links, promo codes…) are on its manage page.
 */
export default async function OrganizerDashboard({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireOrganizer();
  const verified = isVerifiedOrganizer(user);
  const weekAgo = new Date(Date.now() - WEEK_MS);
  const [me, events, revenue, week, weekByEvent, balance] = await Promise.all([
    verified
      ? null
      : prisma.user.findUnique({ where: { id: user.id }, select: { verificationRequestedAt: true, payoutAccount: { select: { id: true } } } }),
    prisma.event.findMany({ where: { organizerId: user.id }, include: { ticketTypes: true } }),
    prisma.order.groupBy({
      by: ["eventId"],
      where: { status: "PAID", event: { organizerId: user.id } },
      _sum: { amountKobo: true, feeKobo: true },
    }),
    prisma.order.aggregate({
      where: { status: "PAID", paidAt: { gte: weekAgo }, event: { organizerId: user.id } },
      _sum: { quantity: true, amountKobo: true, feeKobo: true },
    }),
    prisma.order.groupBy({
      by: ["eventId"],
      where: { status: "PAID", paidAt: { gte: weekAgo }, event: { organizerId: user.id } },
      _sum: { quantity: true },
    }),
    balanceFor(user.id),
  ]);

  // The organizer's share of each event: what buyers paid minus Look4Event's service fee.
  const earnedBy = new Map(revenue.map((r) => [r.eventId, (r._sum.amountKobo ?? 0) - (r._sum.feeKobo ?? 0)]));
  const soldThisWeek = new Map(weekByEvent.map((r) => [r.eventId, r._sum.quantity ?? 0]));
  const weekTickets = week._sum.quantity ?? 0;
  const weekEarned = (week._sum.amountKobo ?? 0) - (week._sum.feeKobo ?? 0);

  const isPast = (e: (typeof events)[number]) => Boolean(e.cancelledAt) || hasEnded(e);
  const byStart = (a: { startsAt: Date }, b: { startsAt: Date }) => a.startsAt.getTime() - b.startsAt.getTime();
  const groups: Record<Tab, typeof events> = {
    upcoming: events.filter((e) => !isPast(e) && e.status === "APPROVED").sort(byStart),
    review: events.filter((e) => !isPast(e) && e.status !== "APPROVED").sort(byStart),
    past: events.filter(isPast).sort((a, b) => byStart(b, a)),
  };
  const asked = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.key === asked) ? (asked as Tab) : groups.upcoming.length || !groups.review.length ? "upcoming" : "review";
  const next = groups.upcoming[0] ?? null;

  // Things only the organizer can move forward, most urgent first.
  const unpaid = groups.review.filter((e) => e.status === "UNPAID");
  const rejected = groups.review.filter((e) => e.status === "REJECTED");
  const today = groups.upcoming.filter((e) => ["Today", "Happening now"].includes(whenLabel(e)));
  const canWithdraw = balance.availableKobo >= MIN_WITHDRAWAL_KOBO;
  const todo = today.length + unpaid.length + rejected.length + (canWithdraw ? 1 : 0);

  if (events.length === 0) return <FirstEvent name={user.name} unverified={me} />;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="eyebrow">Organizer dashboard</p>
          <h1 className="mt-2 text-3xl font-medium sm:text-4xl">Hi {user.name.split(" ")[0]}</h1>
          <p className="mt-1 text-muted">
            {groups.upcoming.length === 1 ? "1 upcoming event" : `${groups.upcoming.length} upcoming events`}
            {groups.review.length ? ` · ${groups.review.length} in review` : ""}
          </p>
        </div>
        <Link href="/organizer/events/new" className="btn-primary">
          <PlusIcon className="h-4 w-4" strokeWidth={2.4} /> Create event
        </Link>
      </section>

      {(todo > 0 || me) && (
        <section aria-labelledby="todo" className="space-y-2.5">
          <h2 id="todo" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted">
            <AlertIcon className="h-4 w-4" /> Needs you
          </h2>
          {today.map((e) =>
            e.access === "PUBLIC" ? (
              <TodoRow key={e.id} text={<><b>{e.title}</b> is {whenLabel(e) === "Today" ? "today" : "on now"}. Scan tickets at the gate.</>}>
                <Link href={`/organizer/events/${e.id}/scan`} className="btn-primary h-9 shrink-0 px-4 text-xs">
                  <ScanQrIcon className="h-4 w-4" /> Scan tickets
                </Link>
              </TodoRow>
            ) : (
              <TodoRow key={e.id} text={<><b>{e.title}</b> is {whenLabel(e) === "Today" ? "today" : "on now"}. Guests join from their guest page.</>}>
                <Link href={`/organizer/events/${e.id}/guest-preview`} className="btn-primary h-9 shrink-0 px-4 text-xs">
                  Check guest page
                </Link>
              </TodoRow>
            ),
          )}
          {unpaid.map((e) => {
            const fee = hostingFeeKobo(e.access, e.ticketTypes);
            return (
              <TodoRow
                key={e.id}
                text={<><b>{e.title}</b> isn&apos;t live yet. {e.access === "PUBLIC" ? "Free events cost" : "Hosting it costs"} {naira(fee)}.</>}
              >
                <PayEventFeeButton eventId={e.id} label={`Pay ${naira(fee)}`} />
              </TodoRow>
            );
          })}
          {rejected.map((e) => (
            <TodoRow key={e.id} text={<><b>{e.title}</b> wasn&apos;t approved{e.reviewNote ? `: ${e.reviewNote}` : "."}</>}>
              <Link href={`/organizer/events/${e.id}/edit`} className="btn-ghost h-9 shrink-0 bg-paper px-4 text-xs">
                <PencilIcon className="h-4 w-4" /> Fix it
              </Link>
            </TodoRow>
          ))}
          {canWithdraw && (
            <TodoRow text={<><b>{money(balance.availableKobo)}</b> is ready to withdraw to your bank.</>}>
              <Link href="/organizer/payouts" className="btn-ghost h-9 shrink-0 bg-paper px-4 text-xs">
                <BanknoteIcon className="h-4 w-4" /> Withdraw
              </Link>
            </TodoRow>
          )}
          {me && <UnverifiedOrganizerNotice requested={Boolean(me.verificationRequestedAt)} hasBankAccount={Boolean(me.payoutAccount)} />}
        </section>
      )}

      {next && <NextUp event={next} earned={earnedBy.get(next.id) ?? 0} soldThisWeek={soldThisWeek.get(next.id) ?? 0} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted">Money</h2>
            <BanknoteIcon className="h-5 w-5 text-brand-600" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums">{money(balance.availableKobo)}</p>
          <p className="text-sm text-muted">
            ready to withdraw · {money(balance.earnedKobo)} earned in all
            {balance.upcomingKobo > 0 ? ` (${money(balance.upcomingKobo)} unlocks after upcoming events)` : ""}
          </p>
          <Link href="/organizer/payouts" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            Earnings & payouts <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </section>
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted">Last 7 days</h2>
            <TrendingUpIcon className="h-5 w-5 text-brand-600" />
          </div>
          <p className="mt-2 text-3xl font-extrabold tabular-nums">
            {weekTickets.toLocaleString()} <span className="text-base font-semibold text-muted">{weekTickets === 1 ? "ticket" : "tickets"}</span>
          </p>
          <p className="text-sm text-muted">{weekTickets ? `${money(weekEarned)} earned` : "No sales this week yet. Share your events to get going."}</p>
        </section>
      </div>

      <section aria-labelledby="your-events">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="your-events" className="text-lg font-extrabold">Your events</h2>
          <nav aria-label="Event groups" className="flex gap-1 rounded-full bg-sand/70 p-1">
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={t.key === "upcoming" ? "/organizer?tab=upcoming" : `/organizer?tab=${t.key}`}
                aria-current={tab === t.key ? "page" : undefined}
                scroll={false}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${tab === t.key ? "bg-paper text-ink shadow-sm" : "text-muted hover:text-ink"}`}
              >
                {t.label} <span className="tabular-nums text-muted">{groups[t.key].length}</span>
              </Link>
            ))}
          </nav>
        </div>
        {groups[tab].length === 0 ? (
          <p className="card p-6 text-center text-sm text-muted">
            {tab === "upcoming" ? "No live upcoming events." : tab === "review" ? "Nothing waiting for review." : "No past events yet."}
          </p>
        ) : (
          <div className="card divide-y divide-line overflow-hidden">
            {groups[tab].map((e) => (
              <EventRow key={e.id} event={e} earned={earnedBy.get(e.id) ?? 0} />
            ))}
          </div>
        )}
      </section>

      <p className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm">
        <Link href={`/organizers/${user.id}`} className="font-semibold text-muted hover:text-ink">Your public page</Link>
        <Link href="/organizer/scan" className="font-semibold text-muted hover:text-ink">Scan tickets</Link>
        <Link href="/help" className="font-semibold text-muted hover:text-ink">Help</Link>
      </p>
    </div>
  );
}

type DashEvent = Awaited<ReturnType<typeof prisma.event.findMany<{ include: { ticketTypes: true } }>>>[number];

function TodoRow({ text, children }: { text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center">
      <p className="flex-1 text-ink">{text}</p>
      {children && <div className="flex shrink-0">{children}</div>}
    </div>
  );
}

/** The soonest live event, with its ticket sales and the actions organizers use most. */
function NextUp({ event, earned, soldThisWeek }: { event: DashEvent; earned: number; soldThisWeek: number }) {
  const sold = event.ticketTypes.reduce((n, t) => n + t.sold, 0);
  const cap = event.ticketTypes.reduce((n, t) => n + t.quantity, 0);
  const pct = cap ? Math.round((sold / cap) * 100) : 0;
  return (
    <section aria-labelledby="next-up" className="card overflow-hidden">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="relative h-20 w-20 shrink-0 self-start overflow-hidden rounded-2xl sm:h-28 sm:w-28 sm:self-center">
          <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="sm" showTitle={false} />
        </div>
        <div className="min-w-0 flex-1">
          <p id="next-up" className="text-xs font-bold uppercase tracking-wide text-brand-700">
            Next up · {whenLabel(event)}
          </p>
          <Link href={`/organizer/events/${event.id}`} className="mt-1 block text-xl font-extrabold leading-tight hover:text-brand-700">
            {event.title}
          </Link>
          <p className="mt-0.5 text-sm text-muted">
            {eventDate(event.startsAt)} · {event.venue}
          </p>
          <div className="mt-3">
            <div className="flex justify-between text-xs text-muted">
              <span>
                <b className="text-ink">{sold.toLocaleString()}</b> / {cap.toLocaleString()} sold
                {soldThisWeek ? ` · +${soldThisWeek.toLocaleString()} this week` : ""}
              </span>
              <span className="font-semibold text-ink">{money(earned)}</span>
            </div>
            <div role="meter" aria-label={`${pct}% sold`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-100">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-page px-4 py-3 sm:px-5">
        {event.access !== "PRIVATE" && (
          <ShareButton
            title={event.title}
            caption={shareCaption(event)}
            flyerUrl={event.imageUrl ? `/api/events/${event.slug}/flyer?v=${imageIdFromUrl(event.imageUrl) ?? "link"}` : null}
            fileName={`${event.slug}.jpg`}
          />
        )}
        {event.access === "PUBLIC" ? (
          <Link href={`/organizer/events/${event.id}/scan`} className="btn-ghost h-10 bg-paper px-4 text-sm">
            <ScanQrIcon className="h-4 w-4" /> Scan tickets
          </Link>
        ) : (
          <Link href={`/organizer/events/${event.id}/access`} className="btn-ghost h-10 bg-paper px-4 text-sm">
            {event.access === "CODE" ? "Access codes" : "Invite links"}
          </Link>
        )}
        <Link href={`/organizer/events/${event.id}`} className="btn-primary h-10 px-4 text-sm sm:ml-auto">
          Manage event <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

function EventRow({ event: e, earned }: { event: DashEvent; earned: number }) {
  const cat = categoryMeta(e.category);
  const sold = e.ticketTypes.reduce((n, t) => n + t.sold, 0);
  const cap = e.ticketTypes.reduce((n, t) => n + t.quantity, 0);
  const pct = cap ? Math.round((sold / cap) * 100) : 0;
  const ended = hasEnded(e);
  return (
    <Link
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
      <p className="text-right font-bold tabular-nums text-ink sm:col-start-4 sm:row-start-1">{money(earned)}</p>
      <div className="col-span-2 col-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
        <div className="flex justify-between text-xs text-muted">
          <span>
            {sold.toLocaleString()} / {cap.toLocaleString()} sold
          </span>
          <span>{pct}%</span>
        </div>
        <div role="meter" aria-label={`${e.title}: ${pct}% sold`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-100">
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ChevronRightIcon className="hidden h-5 w-5 text-[#c9bba6] transition group-hover:translate-x-0.5 group-hover:text-brand-600 sm:col-start-5 sm:row-start-1 sm:block" />
    </Link>
  );
}

/** A new organizer with no events: one clear next step. */
function FirstEvent({ name, unverified }: { name: string; unverified: { verificationRequestedAt: Date | null; payoutAccount: { id: string } | null } | null }) {
  const steps = [
    { icon: <PlusIcon className="h-5 w-5" />, title: "Create your event", text: "Add a flyer, the date and venue, and your ticket prices." },
    { icon: <ShareIcon className="h-5 w-5" />, title: "Share it", text: "Post your event link on WhatsApp, Instagram and your class groups." },
    { icon: <TicketIcon className="h-5 w-5" />, title: "Scan at the gate", text: "Buyers get QR tickets. Scan them with your phone on the day." },
  ];
  return (
    <div className="space-y-6">
      <section className="border-b border-line pb-6">
        <p className="eyebrow">Organizer dashboard</p>
        <h1 className="mt-2 text-3xl font-medium sm:text-4xl">Welcome, {name.split(" ")[0]}</h1>
        <p className="mt-1 text-muted">Here&apos;s how hosting on Look4Event works.</p>
        {unverified && (
          <div className="mt-4">
            <UnverifiedOrganizerNotice requested={Boolean(unverified.verificationRequestedAt)} hasBankAccount={Boolean(unverified.payoutAccount)} />
          </div>
        )}
      </section>
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">{s.icon}</span>
            <p className="mt-3 font-bold">
              {i + 1}. {s.title}
            </p>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </li>
        ))}
      </ol>
      <div className="card flex flex-col items-center gap-3 p-8 text-center">
        <CalendarIcon className="h-8 w-8 text-brand-600" />
        <p className="text-lg font-extrabold">Ready when you are</p>
        <Link href="/organizer/events/new" className="btn-primary">
          <PlusIcon className="h-4 w-4" strokeWidth={2.4} /> Create your first event
        </Link>
      </div>
    </div>
  );
}
