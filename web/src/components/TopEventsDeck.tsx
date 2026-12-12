"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import EventCover from "./EventCover";
import type { EventCardData } from "./EventCard";
import { ArrowRightIcon, FlameIcon } from "./icons";
import { dateParts, lowestPrice, naira } from "@/lib/format";

export type DeckEvent = EventCardData & { id: string; going: number; thisWeek: boolean };

const ROTATE_MS = 5000;

/** Where each card sits in the stack: 0 = front, 1 = peeking right, 2 = peeking left. */
const SLOT = [
  "z-30 translate-x-0 rotate-0 scale-100 opacity-100",
  "z-20 translate-x-[13%] rotate-[6deg] scale-[0.9] opacity-90",
  "z-10 -translate-x-[13%] -rotate-[6deg] scale-[0.86] opacity-80",
];

/**
 * The home page's top events (most tickets taken this week) as a stack of posters that rotates every
 * few seconds. Pauses on hover, focus or touch; swipe or tap the dots to move; no auto-rotation for
 * people who prefer reduced motion.
 */
export default function TopEventsDeck({ events }: { events: DeckEvent[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false);
  const touchX = useRef<number | null>(null);
  const n = events.length;

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (paused || still || n < 2) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % n), ROTATE_MS);
    return () => clearTimeout(t);
  }, [active, paused, still, n]);

  if (!n) return null;
  const go = (i: number) => setActive(((i % n) + n) % n);
  const e = events[active];
  const d = dateParts(e.startsAt);
  const price = lowestPrice(e.ticketTypes);

  return (
    <div
      className="relative isolate mx-auto w-full max-w-[340px] md:mx-0 md:justify-self-end"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(ev) => {
        touchX.current = ev.touches[0].clientX;
        setPaused(true);
      }}
      onTouchEnd={(ev) => {
        const dx = ev.changedTouches[0].clientX - (touchX.current ?? 0);
        if (Math.abs(dx) > 40) go(active + (dx < 0 ? 1 : -1));
        touchX.current = null;
        setPaused(false);
      }}
      aria-roledescription="carousel"
      aria-label="Top events this week"
    >
      {/* Harmattan sun behind the stack. */}
      <span aria-hidden className="absolute -right-8 -top-8 h-44 w-44 rounded-full bg-[#ead3ad] sm:-right-12 sm:h-52 sm:w-52" />

      <div className="relative aspect-[4/5]">
        {events.map((ev, i) => {
          const slot = (i - active + n) % n;
          const front = slot === 0;
          return (
            <Link
              key={ev.id}
              href={`/events/${ev.slug}`}
              tabIndex={front ? 0 : -1}
              aria-hidden={!front}
              onClick={(c) => {
                if (!front) {
                  c.preventDefault();
                  go(i);
                }
              }}
              className={`festive-card absolute inset-0 overflow-hidden rounded-2xl border border-ink/10 bg-ink shadow-[var(--shadow-lift)] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${SLOT[Math.min(slot, 2)]}`}
            >
              <EventCover title={ev.title} category={ev.category} imageUrl={ev.imageUrl} size="lg" showCategory={false} />
              <span className="festive-pin absolute left-3 top-3 z-10 rounded-full bg-paper px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm">
                #{i + 1} {ev.thisWeek ? "this week" : "coming up"}
              </span>
              {ev.going >= 3 && (
                <span className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-semibold text-page backdrop-blur-sm">
                  <FlameIcon className="h-3.5 w-3.5 text-[#f0a35e]" /> {ev.going} going
                </span>
              )}
            </Link>
          );
        })}
      </div>

      <div className="relative mt-5 flex items-start justify-between gap-4" aria-live={paused ? "polite" : "off"}>
        <Link href={`/events/${e.slug}`} className="group min-w-0">
          <p className="eyebrow">
            {d.weekday} {d.day} {d.month} · {d.time}
          </p>
          <p className="mt-1 truncate font-display text-xl font-semibold text-ink group-hover:text-brand-600">{e.title}</p>
          <p className="truncate text-sm text-muted">{e.venue}</p>
        </Link>
        <Link
          href={`/events/${e.slug}`}
          className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-page transition hover:bg-brand-600"
        >
          {price === 0 ? "Free" : naira(price)}
          <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
        </Link>
      </div>

      {n > 1 && (
        <div className="relative mt-4 flex gap-2" role="tablist" aria-label="Choose a top event">
          {events.map((ev, i) => (
            <button
              key={ev.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={`#${i + 1}: ${ev.title}`}
              onClick={() => go(i)}
              className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-line"
            >
              {i === active && (
                <span
                  key={`${active}-${paused}`}
                  className="absolute inset-0 origin-left rounded-full bg-brand-600"
                  style={still || paused ? undefined : { animation: `grow-x ${ROTATE_MS}ms linear` }}
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
