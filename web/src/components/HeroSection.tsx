import Link from "next/link";
import EventCover from "./EventCover";
import SearchBar from "./SearchBar";
import { ArrowRightIcon } from "./icons";
import type { EventCardData } from "./EventCard";
import type { Season } from "@/lib/season";
import { CATEGORIES, dateParts, lowestPrice, naira } from "@/lib/format";

/**
 * Home page opening: an editorial headline (seasonal in December), the search box and quick
 * category links on the left; the next real event's flyer, big, on the right.
 */
export default function HeroSection({ season, featured }: { season: Season | null; featured: EventCardData | null }) {
  const [first, second] = season?.headline ?? ["Find what's on", "at OOU."];
  return (
    <section className="grid items-center gap-8 pt-2 max-md:-mx-4 max-md:overflow-x-clip max-md:px-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:gap-12 md:pt-6">
      <div className="animate-fade-up">
        <p className="eyebrow flex items-center gap-2">
          {season ? (
            <>
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-festive" />
              <span className="text-festive">{season.label}</span>
              <span aria-hidden>·</span>
              <span>OOU, Ago-Iwoye</span>
            </>
          ) : (
            <span>Events and tickets at OOU</span>
          )}
        </p>
        <h1 className="mt-4 text-[2.6rem] font-medium leading-[1.02] text-ink min-[400px]:text-5xl sm:text-6xl lg:text-[4.4rem]">
          {first}
          <br />
          <em className="font-normal text-brand-600">{second}</em>
        </h1>
        <p className="mt-5 max-w-md text-[15px] leading-relaxed text-muted sm:text-base">
          {season?.line ??
            "Parties, concerts, talks and more, from verified organizers. Pay with Paystack and walk in with the QR code on your phone."}
        </p>

        <SearchBar className="mt-7 max-w-lg" />

        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span>Popular:</span>
          {CATEGORIES.slice(0, 4).map((c) => (
            <Link
              key={c.value}
              href={`/events?category=${c.value}`}
              className="font-medium text-ink underline decoration-line decoration-2 underline-offset-4 transition hover:decoration-brand-600"
            >
              {c.short}
            </Link>
          ))}
        </p>
      </div>

      {featured ? <Featured event={featured} /> : <Placeholder />}
    </section>
  );
}

/** The next event, as a poster with its details underneath. */
function Featured({ event }: { event: EventCardData }) {
  const d = dateParts(event.startsAt);
  const price = lowestPrice(event.ticketTypes);
  return (
    <div className="animate-fade-up relative mx-auto w-full max-w-[400px] md:mx-0 md:justify-self-end" style={{ animationDelay: "80ms" }}>
      {/* Harmattan sun: a flat, hazy disc behind the poster. */}
      <span aria-hidden className="absolute -right-6 -top-6 h-44 w-44 rounded-full bg-[#ead3ad] sm:-right-10 sm:-top-8 sm:h-56 sm:w-56" />
      <Link href={`/events/${event.slug}`} className="group relative block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-ink/10 bg-ink shadow-[var(--shadow-lift)]">
          <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="lg" />
        </div>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow">Next up · {d.weekday} {d.day} {d.month}</p>
            <p className="mt-1 truncate font-display text-xl font-semibold text-ink group-hover:text-brand-600 sm:text-2xl">
              {event.title}
            </p>
            <p className="truncate text-sm text-muted">{event.venue}</p>
          </div>
          <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-page transition group-hover:bg-brand-600">
            {price === 0 ? "Free" : naira(price)}
            <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
          </span>
        </div>
      </Link>
    </div>
  );
}

/** Shown when nothing is on yet: a typographic card instead of a fake event. */
function Placeholder() {
  return (
    <div className="relative mx-auto w-full max-w-[400px] md:mx-0 md:justify-self-end">
      <span aria-hidden className="absolute -right-6 -top-6 h-44 w-44 rounded-full bg-[#ead3ad] sm:h-56 sm:w-56" />
      <div className="relative flex aspect-[4/5] flex-col justify-between rounded-2xl bg-ink p-7 text-page">
        <p className="eyebrow text-page/60">Coming soon</p>
        <p className="font-display text-4xl font-medium leading-tight">
          The first events of the season land here.
        </p>
        <Link href="/organizers/apply" className="text-sm font-semibold text-[#e8c99b] underline underline-offset-4">
          Hosting something? Sell tickets on Look4Event
        </Link>
      </div>
    </div>
  );
}
