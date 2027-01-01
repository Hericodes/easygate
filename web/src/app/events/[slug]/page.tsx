import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { DELETED_NAME } from "@/lib/deleted-account";
import { getCurrentUser, isAdmin, isVerifiedOrganizer } from "@/lib/auth";
import { imageIdFromUrl } from "@/lib/images";
import { availability, categoryMeta, dateParts, lowestPrice, naira } from "@/lib/format";
import { shareCaption, shareDescription } from "@/lib/event-share";
import Avatar from "@/components/Avatar";
import Countdown from "@/components/Countdown";
import EventCover from "@/components/EventCover";
import FlyerViewer from "@/components/FlyerViewer";
import MobileBuyBar from "@/components/MobileBuyBar";
import ShareButton from "@/components/ShareButton";
import SaveButton from "@/components/SaveButton";
import FollowButton from "@/components/FollowButton";
import { campusInfo } from "@/lib/campus";
import TicketOptions from "@/components/TicketOptions";
import GuestRegisterForm, { type GuestAccount } from "@/components/GuestRegisterForm";
import FindMyTicket from "@/components/FindMyTicket";
import { findForAccount } from "@/lib/find-ticket";
import { guestRegistration } from "@/lib/guest-orders";
import { cachedEventPage } from "@/lib/events";
import { AlertIcon, CalendarIcon, ChevronLeftIcon, GlobeIcon, KeyIcon, LockIcon, MapPinIcon, ShieldCheckIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

// Shared by the page and its link-preview details, so the event is only loaded once per request
// (and usually not at all: it's a saved copy, thrown away whenever the event changes).
const getEvent = cache((slug: string) => cachedEventPage(slug));

/** What WhatsApp, X, Facebook and others show when the event link is shared: title, when/where/price and the flyer. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEvent(slug);
  // Private events are only seen through invite links, and never by search engines or link previews.
  if (!event || !event.published || event.status !== "APPROVED" || event.access === "PRIVATE") {
    return { title: "Event · Look4Event", robots: { index: false } };
  }
  const description = shareDescription(event);
  // The version changes when the flyer does, so apps fetch the new picture instead of a cached one.
  const version = imageIdFromUrl(event.imageUrl) ?? (event.imageUrl ? "link" : "card");
  const image = {
    url: `/api/events/${event.slug}/share-image?v=${version}`,
    width: 1200,
    height: 630,
    alt: event.imageUrl ? `${event.title} flyer` : event.title,
    type: "image/jpeg",
  };
  return {
    title: `${event.title} · Look4Event`,
    description,
    alternates: { canonical: `/events/${event.slug}` },
    openGraph: { type: "website", siteName: "Look4Event", title: event.title, description, url: `/events/${event.slug}`, images: [image] },
    twitter: { card: "summary_large_image", title: event.title, description, images: [image] },
  };
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ promo?: string; code?: string; payment?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  // A shared link with a promo code (?promo=EARLYBIRD) carries it into checkout.
  const promo = (sp.promo ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  // A code-only event's link with its access code (?code=TEAM2027) fills in the code box.
  const accessCode = (sp.code ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const [event, user] = await Promise.all([getEvent(slug), getCurrentUser()]);
  if (!event || !event.published) notFound();
  // Events waiting for review (or rejected) are only visible to their organizer and admins.
  const approved = event.status === "APPROVED";
  const canPreview = Boolean(user && (event.organizerId === user.id || isAdmin(user)));
  if (!approved && !canPreview) notFound();
  // A private event's page is only for its organizer and admins; guests see it through their invite link.
  const isPrivate = event.access === "PRIVATE";
  const isCode = event.access === "CODE";
  const online = isPrivate || isCode;
  if (isPrivate && !canPreview) notFound();

  const [saved, following] = user
    ? await Promise.all([
        prisma.savedEvent.findUnique({ where: { userId_eventId: { userId: user.id, eventId: event.id } }, select: { eventId: true } }),
        prisma.follow.findUnique({
          where: { followerId_organizerId: { followerId: user.id, organizerId: event.organizerId } },
          select: { organizerId: true },
        }),
      ])
    : [null, null];
  const cancelled = Boolean(event.cancelledAt);
  const cat = categoryMeta(event.category);
  const start = dateParts(event.startsAt);
  const end = event.endsAt ? dateParts(event.endsAt) : null;
  const { soldOut } = availability(event.ticketTypes);
  const price = lowestPrice(event.ticketTypes);

  return (
    <div>
      {isPrivate && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
          <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
          <p>
            <span className="font-semibold">Private event. </span>
            Only you can see this page. Guests open the event through their invite link and register there.
          </p>
        </div>
      )}

      {!approved && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#e7c98f] bg-[#f8ecd3] px-4 py-3 text-sm text-[#6b4a12]">
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">Preview only. </span>
            {event.status === "PENDING"
              ? "This event is waiting for admin review. Students can't see it or buy tickets yet."
              : `This event wasn't approved${event.reviewNote ? `: ${event.reviewNote}` : "."} Students can't see it.`}
          </p>
        </div>
      )}

      {cancelled && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">This event has been cancelled. </span>
            {event.cancelReason ? `${event.cancelReason}. ` : ""}Everyone who paid is being refunded in full; tickets no longer work.
          </p>
        </div>
      )}

      <div className="mb-5 flex items-center justify-between">
        <Link href="/events" className="inline-flex items-center gap-1 py-2 text-sm font-medium text-muted hover:text-ink">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.2} /> All events
        </Link>
        <div className="flex items-center gap-2">
          {approved && !cancelled && !isPrivate && <SaveButton slug={event.slug} initial={Boolean(saved)} loggedIn={Boolean(user)} />}
          {!isPrivate && <ShareButton
            title={event.title}
            caption={shareCaption(event)}
            flyerUrl={approved && event.imageUrl ? `/api/events/${event.slug}/flyer?v=${imageIdFromUrl(event.imageUrl) ?? "link"}` : null}
            fileName={`${event.slug}.jpg`}
          />}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
        {/* Poster */}
        <div className="animate-fade-in lg:sticky lg:top-24 lg:self-start">
          <div className="relative mx-auto aspect-[4/5] max-w-[460px] overflow-hidden rounded-2xl border border-ink/10 bg-ink">
            {event.imageUrl ? (
              <div className="absolute inset-0 flex justify-center">
                <FlyerViewer src={event.imageUrl} title={event.title} />
              </div>
            ) : (
              <EventCover title={event.title} category={event.category} size="lg" />
            )}
          </div>
        </div>

        {/* Details */}
        <article className="animate-fade-up min-w-0" style={{ animationDelay: "60ms" }}>
          <p className="eyebrow">
            {isCode && (
              <span className="mr-2 inline-flex items-center gap-1 text-brand-700">
                <KeyIcon className="h-3.5 w-3.5" /> Code needed ·
              </span>
            )}
            {cat.label} · {start.weekday} {start.day} {start.month}
          </p>
          <h1 className="mt-3 text-4xl font-medium leading-[1.05] sm:text-5xl">{event.title}</h1>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {event.organizer.name === DELETED_NAME ? (
              <p className="text-sm text-muted">The organizer has closed their account.</p>
            ) : (
              <>
                <Link href={`/organizers/${event.organizer.id}`} className="group flex min-w-0 items-center gap-3">
                  <Avatar name={event.organizer.name} src={event.organizer.avatarUrl} size="sm" />
                  <p className="text-sm text-muted">
                    by <span className="font-semibold text-ink group-hover:text-brand-600">{event.organizer.name}</span>
                    {isVerifiedOrganizer(event.organizer) && (
                      <span className="ml-2 inline-flex items-center gap-1 text-accent">
                        <ShieldCheckIcon className="h-4 w-4" /> Verified
                      </span>
                    )}
                  </p>
                </Link>
                {user?.id !== event.organizerId && (
                  <FollowButton
                    organizerId={event.organizer.id}
                    initial={Boolean(following)}
                    loggedIn={Boolean(user)}
                    followers={event.organizer._count.followers}
                    compact
                  />
                )}
              </>
            )}
          </div>

          <div className="mt-6">
            <Countdown startsAt={event.startsAt.toISOString()} endsAt={event.endsAt?.toISOString() ?? null} />
          </div>

          <dl className="mt-7 divide-y divide-line border-y border-line">
            <InfoRow
              icon={<CalendarIcon className="h-5 w-5" />}
              label="When"
              title={`${start.weekday}, ${start.day} ${start.month} ${start.year}`}
              sub={end ? `${start.time} – ${end.time}` : `Starts at ${start.time}`}
            />
            {online ? (
              <InfoRow icon={<GlobeIcon className="h-5 w-5" />} label="Where" title="Online" sub="Registered guests get the meeting link." />
            ) : (
              <InfoRow icon={<MapPinIcon className="h-5 w-5" />} label="Where" title={event.venue} sub={campusInfo(event.campus).name} />
            )}
          </dl>

          <div id="tickets" className="mt-8 scroll-mt-24">
            {cancelled ? (
              <div className="card p-5 text-sm text-muted">
                <h2 className="text-xl font-medium text-ink">Tickets</h2>
                <p className="mt-1">This event was cancelled, so tickets are no longer on sale.</p>
              </div>
            ) : online ? (
              isPrivate ? (
                <div className="card p-5 text-sm text-muted">
                  <h2 className="text-xl font-medium text-ink">Registration</h2>
                  <p className="mt-1">Guests register through their invite link. Manage links from the event&apos;s Access page.</p>
                </div>
              ) : !approved ? (
                <div className="card p-5 text-sm text-muted">
                  <h2 className="text-xl font-medium text-ink">Registration</h2>
                  <p className="mt-1">Registration opens as soon as an admin approves this event.</p>
                </div>
              ) : (
                <CodeRegistration
                  event={event}
                  organizerName={event.organizer.name}
                  initialCode={accessCode}
                  userId={user?.id ?? null}
                  paymentFailed={sp.payment === "failed"}
                  account={user ? { name: user.name, email: user.email, verified: Boolean(user.emailVerifiedAt) } : null}
                />
              )
            ) : approved ? (
              <TicketOptions slug={event.slug} ticketTypes={event.ticketTypes} loggedIn={Boolean(user)} maxPerUser={event.maxPerUser} promo={promo} />
            ) : (
              <div className="card p-5 text-sm text-muted">
                <h2 className="text-xl font-medium text-ink">Tickets</h2>
                <p className="mt-1">Tickets go on sale as soon as an admin approves this event.</p>
              </div>
            )}
          </div>

          {approved && !isPrivate && (
            <FindMyTicket slug={event.slug} online={isCode} loggedIn={Boolean(user)} mine={user ? await findForAccount(event.id, user) : null} />
          )}

          <section className="mt-10">
            <h2 className="text-2xl font-medium">About this event</h2>
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-ink/80">{event.description}</p>
          </section>
        </article>
      </div>

      {approved && !cancelled && !soldOut && !isPrivate && (
        <MobileBuyBar targetId="tickets" label={isCode ? "Register with your code" : price === 0 ? "Free entry" : `From ${naira(price)}`} />
      )}
    </div>
  );
}

function InfoRow({ icon, label, title, sub }: { icon: React.ReactNode; label: string; title: string; sub: string }) {
  return (
    <div className="flex gap-4 py-4">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div className="min-w-0">
        <dt className="eyebrow">{label}</dt>
        <dd className="mt-1 font-semibold leading-snug text-ink">{title}</dd>
        <dd className="text-sm text-muted">{sub}</dd>
      </div>
    </div>
  );
}

const CODE_STATE = {
  cancelled: ["Registration", "This event was cancelled."],
  ended: ["Registration", "This event has ended."],
  closed: ["Registration has closed", "The organizer isn't taking new guests any more."],
  full: ["Registration is full", "Every place has been taken."],
} as const;

/** A code-only event: enter the code, then register with name and email (no account), or log in and pay if places cost money. */
async function CodeRegistration({
  event,
  organizerName,
  initialCode,
  userId,
  paymentFailed,
  account,
}: {
  event: Parameters<typeof guestRegistration>[0] & {
    slug: string;
    guestsNeedAccount: boolean;
  };
  organizerName: string;
  initialCode: string;
  userId: string | null;
  paymentFailed: boolean;
  account: GuestAccount | null;
}) {
  const { state, ticketTypes } = await guestRegistration(event, userId ? { id: userId } : null);
  if (state !== "open") {
    return (
      <div className="card p-5 text-sm text-muted">
        <h2 className="text-xl font-medium text-ink">{CODE_STATE[state][0]}</h2>
        <p className="mt-1">{CODE_STATE[state][1]}</p>
      </div>
    );
  }
  return (
    <GuestRegisterForm
      mode={{ kind: "code", slug: event.slug, initialCode }}
      organizerName={organizerName}
      account={account}
      needsAccount={event.guestsNeedAccount}
      returnTo={`/events/${event.slug}`}
      ticketTypes={ticketTypes}
      paymentFailed={paymentFailed}
    />
  );
}
