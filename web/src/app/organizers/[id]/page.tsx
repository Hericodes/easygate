import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { getCurrentUser, isVerifiedOrganizer } from "@/lib/auth";
import { upcomingWhere } from "@/lib/events";
import { publicCached } from "@/lib/public-cache";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import EventGrid from "@/components/EventGrid";
import FollowButton from "@/components/FollowButton";
import { BadgeCheckIcon, CalendarIcon, ChevronLeftIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

// Saved copies, thrown away whenever the organiser, their events or their followers change (see public-cache.ts).
const organizerById = publicCached(
  (id: string) =>
    prisma.user.findFirst({
      where: { id, role: { in: ["ORGANIZER", "ADMIN", "SUPER_ADMIN"] } },
      select: {
        id: true,
        name: true,
        bio: true,
        avatarUrl: true,
        createdAt: true,
        role: true,
        organizerVerifiedAt: true,
        _count: { select: { followers: true } },
        applications: { where: { status: "APPROVED" }, orderBy: { reviewedAt: "desc" }, take: 1, select: { orgName: true } },
      },
    }),
  "organizer",
);
const getOrganizer = cache((id: string) => organizerById(id));

const organizerEvents = publicCached(
  (id: string) =>
    Promise.all([
      prisma.event.findMany({
        where: upcomingWhere({ organizerId: id }),
        orderBy: { startsAt: "asc" },
        take: 24,
        include: { ticketTypes: { select: { priceKobo: true, quantity: true, sold: true, held: true } } },
      }),
      prisma.event.count({ where: { organizerId: id, status: "APPROVED", cancelledAt: null, access: { not: "PRIVATE" } } }),
    ]),
  "organizerEvents",
);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const o = await getOrganizer((await params).id);
  if (!o) return { title: "Organizer · Look4Event" };
  return {
    title: `${o.name} · Look4Event`,
    description: o.bio ?? `Upcoming events by ${o.name} on Look4Event.`,
    alternates: { canonical: `/organizers/${o.id}` },
  };
}

/** An organizer's public page: who they are, how many follow them, and their upcoming events. */
export default async function OrganizerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [organizer, user] = await Promise.all([getOrganizer(id), getCurrentUser()]);
  if (!organizer) notFound();

  const [[events, hosted], following] = await Promise.all([
    organizerEvents(id),
    user
      ? prisma.follow.findUnique({ where: { followerId_organizerId: { followerId: user.id, organizerId: id } }, select: { organizerId: true } })
      : null,
  ]);
  const orgName = organizer.applications[0]?.orgName;
  const since = new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric" }).format(organizer.createdAt);

  return (
    <div className="space-y-8">
      <Link href="/events" className="inline-flex items-center gap-1 py-2 text-sm font-medium text-muted hover:text-ink">
        <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.2} /> All events
      </Link>

      <section className="animate-fade-up flex flex-col gap-5 border-b border-line pb-8 sm:flex-row sm:items-center">
        <Avatar name={organizer.name} src={organizer.avatarUrl} size="lg" />
        <div className="min-w-0 flex-1">
          {isVerifiedOrganizer(organizer) ? (
            <p className="eyebrow flex items-center gap-1.5 text-accent">
              <BadgeCheckIcon className="h-4 w-4" /> Verified organizer
            </p>
          ) : (
            <p className="eyebrow text-muted">Organizer</p>
          )}
          <h1 className="mt-2 text-4xl font-medium sm:text-5xl">{organizer.name}</h1>
          {orgName && orgName !== organizer.name && <p className="mt-1 text-muted">{orgName}</p>}
          {organizer.bio && <p className="mt-3 max-w-xl whitespace-pre-line text-ink/80">{organizer.bio}</p>}
          <p className="mt-3 text-sm text-muted">
            {hosted.toLocaleString()} event{hosted === 1 ? "" : "s"} · {organizer._count.followers.toLocaleString()} follower
            {organizer._count.followers === 1 ? "" : "s"} · on Look4Event since {since}
          </p>
        </div>
        {user?.id !== organizer.id && (
          <FollowButton
            organizerId={organizer.id}
            initial={Boolean(following)}
            loggedIn={Boolean(user)}
            followers={organizer._count.followers}
          />
        )}
      </section>

      <section>
        <h2 className="mb-5 text-2xl font-medium">Upcoming events</h2>
        <EventGrid
          events={events}
          empty={
            <EmptyState
              icon={<CalendarIcon className="h-6 w-6" />}
              title="Nothing coming up right now"
              text={`Follow ${organizer.name} to get an email as soon as they announce their next event.`}
            />
          }
        />
      </section>
    </div>
  );
}
