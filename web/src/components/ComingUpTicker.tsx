import Link from "next/link";
import { dateParts } from "@/lib/format";

/** A slow-scrolling strip of what's coming up (stops for people who prefer reduced motion). */
export default function ComingUpTicker({ events }: { events: { id: string; slug: string; title: string; startsAt: Date }[] }) {
  const items = events.map((e) => {
    const d = dateParts(e.startsAt);
    return (
      <Link key={e.id} href={`/events/${e.slug}`} tabIndex={-1} className="inline-flex shrink-0 items-center gap-3 px-6 hover:text-[#e8c99b]">
        <span className="font-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#e8c99b]">
          {d.weekday} {d.day} {d.month}
        </span>
        <span className="font-display text-lg italic sm:text-xl">{e.title}</span>
        <span aria-hidden className="text-[#e8c99b]">✦</span>
      </Link>
    );
  });
  return (
    <section aria-label="Coming up" className="hero-surface grain -mx-4 -rotate-1 overflow-hidden py-3.5 text-page sm:mx-0 sm:rounded-2xl">
      <div className="flex w-max animate-marquee hover:[animation-play-state:paused]">
        <div className="flex">{items}</div>
        <div className="flex" aria-hidden>
          {items}
        </div>
      </div>
    </section>
  );
}
