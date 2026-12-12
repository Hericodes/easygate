import Link from "next/link";
import { Sparkles } from "./Festive";
import SearchBar from "./SearchBar";
import TopEventsDeck, { type DeckEvent } from "./TopEventsDeck";
import type { Season } from "@/lib/season";
import { CATEGORIES } from "@/lib/format";

/**
 * Home page opening: an editorial headline, the search box and colourful category chips on the left; the
 * week's top events as a rotating stack of posters on the right. In Detty December the words step aside
 * (the site is decorated instead, see Festive.tsx) and the search leads, with a few gold glints around it.
 */
export default function HeroSection({ season, top }: { season: Season | null; top: DeckEvent[] }) {
  const [first, second] = season?.headline ?? ["Find what's on", "at OOU."];
  const christmas = season?.key === "detty-december";
  return (
    <section className="grid items-center gap-10 pt-2 max-md:-mx-4 max-md:overflow-x-clip max-md:px-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-12 md:pt-6">
      <div className="animate-fade-up relative">
        {christmas ? (
          // No words at Christmas; the heading stays for Google and screen readers.
          <h1 className="sr-only">
            {first} {second} Find events and tickets at OOU.
          </h1>
        ) : (
          <>
            <p className="eyebrow flex items-center gap-2">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              <span>Events and tickets at OOU</span>
            </p>
            <h1 className="mt-4 text-[2.6rem] font-medium leading-[1.02] text-ink min-[400px]:text-5xl sm:text-6xl lg:text-[4.4rem]">
              {first}
              <br />
              <em className="font-normal text-brand-600">{second}</em>
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-muted sm:text-base">
              Parties, concerts, talks and more, from verified organizers. Pay with Paystack and walk in with the QR code on your
              phone.
            </p>
          </>
        )}

        {christmas && (
          <Sparkles
            className="-inset-x-2 -inset-y-6"
            spots={[
              { x: 1, y: -2, size: 20 },
              { x: 44, y: -8, size: 14 },
              { x: 86, y: 2, size: 24 },
              { x: 98, y: 60, size: 13 },
              { x: 58, y: 106, size: 18 },
            ]}
          />
        )}
        <SearchBar className={christmas ? "relative mt-6 max-w-lg md:mt-0" : "mt-7 max-w-lg"} />

        <nav aria-label="Browse by type" className="mt-5 flex flex-wrap gap-2">
          {CATEGORIES.filter((c) => c.value !== "OTHER").map((c, i) => (
            <Link
              key={c.value}
              href={`/events?category=${c.value}`}
              className={`animate-fade-up rounded-full px-3.5 py-1.5 text-sm font-semibold transition hover:-translate-y-0.5 hover:shadow-sm ${c.tile}`}
              style={{ animationDelay: `${120 + i * 40}ms` }}
            >
              {c.short}
            </Link>
          ))}
        </nav>
      </div>

      {top.length ? (
        // `isolate` keeps the deck's stacking (cards, sun, label) inside this box, so it can never rise above the header.
        <div className="animate-fade-up relative isolate" style={{ animationDelay: "80ms" }}>
          {christmas && (
            <Sparkles
              className="z-40"
              spots={[
                { x: 3, y: 14, size: 24 },
                { x: 96, y: 30, size: 18 },
                { x: 6, y: 72, size: 15 },
                { x: 93, y: 84, size: 26 },
              ]}
            />
          )}
          <p className="eyebrow relative z-40 mb-4 flex items-center gap-2 md:justify-end">
            <span aria-hidden className="h-px w-6 bg-line" /> Top this week
          </p>
          <TopEventsDeck events={top} />
        </div>
      ) : (
        <Placeholder />
      )}
    </section>
  );
}

/** Shown when nothing is on yet: a typographic card instead of a fake event. */
function Placeholder() {
  return (
    <div className="relative mx-auto w-full max-w-[340px] md:mx-0 md:justify-self-end">
      <span aria-hidden className="absolute -right-6 -top-6 h-44 w-44 rounded-full bg-[#ead3ad] sm:h-52 sm:w-52" />
      <div className="relative flex aspect-[4/5] flex-col justify-between rounded-2xl bg-ink p-7 text-page">
        <p className="eyebrow text-page/60">Coming soon</p>
        <p className="font-display text-4xl font-medium leading-tight">The first events of the season land here.</p>
        <Link href="/organizers/apply" className="text-sm font-semibold text-[#e8c99b] underline underline-offset-4">
          Hosting something? Sell tickets on Look4Event
        </Link>
      </div>
    </div>
  );
}
