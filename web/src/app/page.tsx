import Link from "next/link";
import EmptyState from "@/components/EmptyState";
import EventGrid from "@/components/EventGrid";
import HeroSection from "@/components/HeroSection";
import InstallBanner from "@/components/InstallBanner";
import { ArrowRightIcon, CalendarIcon } from "@/components/icons";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { cachedTopEvents, cachedUpcomingEvents } from "@/lib/events";
import { currentSeason } from "@/lib/season";
import { campusInfo } from "@/lib/campus";
import { currentCampus } from "@/lib/campus-server";
import CampusPicker from "@/components/CampusPicker";
import ComingUpTicker from "@/components/ComingUpTicker";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  const campus = await currentCampus(user);
  const [{ events }, top] = await Promise.all([cachedUpcomingEvents({ campus }, { take: 8 }), cachedTopEvents({ campus })]);
  const organizer = isOrganizer(user);
  const season = currentSeason();
  const upcoming = events;
  const featured = top[0] ?? null;

  return (
    <div className="space-y-12 sm:space-y-16">
      <HeroSection season={season} top={top} />

      {events.length > 1 && <ComingUpTicker events={events} />}

      <section aria-labelledby="upcoming-heading">
        <div className="mb-6 flex items-end justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="eyebrow">{season ? `${season.label} at ${campusInfo(campus).short}` : `On campus · ${campusInfo(campus).short}`}</p>
            <h2 id="upcoming-heading" className="mt-1 text-3xl font-medium sm:text-4xl">
              Upcoming events
            </h2>
          </div>
          <CampusPicker current={campus} next="/" />
          {events.length > 0 && (
            <Link href="/events" className="inline-flex items-center gap-1 py-1 text-sm font-semibold text-ink hover:text-brand-600">
              See all <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
            </Link>
          )}
        </div>
        <EventGrid
          events={upcoming}
          empty={
            featured ? (
              <p className="text-sm text-muted">That&apos;s everything for now. More events are added as organizers publish them.</p>
            ) : (
              <EmptyState
                icon={<CalendarIcon className="h-6 w-6" />}
                title="No upcoming events yet"
                text={`New events at ${campusInfo(campus).short} show up here as soon as organizers publish them. Check back soon.`}
              >
                {organizer ? (
                  <Link href="/organizer/events/new" className="btn-primary">
                    Create an event
                  </Link>
                ) : (
                  <Link href="/organizers/apply" className="btn-ghost">
                    Hosting an event? Sell tickets here
                  </Link>
                )}
              </EmptyState>
            )
          }
        />
      </section>

      <HostBanner organizer={organizer} />

      <InstallBanner />
    </div>
  );
}

/** A short pitch for organizers, with a real next step. */
function HostBanner({ organizer }: { organizer: boolean }) {
  return (
    <section className="hero-surface grain overflow-hidden rounded-2xl text-page">
      <div className="grid gap-8 p-7 sm:p-12 md:grid-cols-[1.2fr_1fr] md:items-end">
        <div>
          <p className="eyebrow text-[#e8c99b]">For organizers</p>
          <h2 className="mt-3 text-4xl font-medium leading-tight sm:text-5xl">
            Hosting something at OOU?
          </h2>
          <p className="mt-4 max-w-md text-page/70">
            Sell tickets online, stop fake tickets at the gate, and check guests in with your phone camera.
          </p>
          <Link href={organizer ? "/organizer/events/new" : "/organizers/apply"} className="btn-white mt-7">
            {organizer ? "Create an event" : "Start hosting"}
            <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
          </Link>
        </div>
        <ol className="space-y-4 border-t border-page/15 pt-6 text-sm md:border-l md:border-t-0 md:pl-8 md:pt-0">
          {[
            ["01", "Apply once", "We verify every organizer, so students trust your event."],
            ["02", "Publish your event", "Upload the flyer and set ticket prices. An admin checks it before it goes live."],
            ["03", "Scan at the gate", "Every ticket has a QR code that only works once."],
          ].map(([n, title, text]) => (
            <li key={n} className="flex gap-4">
              <span className="font-display text-lg text-[#e8c99b]">{n}</span>
              <span>
                <span className="block font-semibold text-page">{title}</span>
                <span className="text-page/60">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
