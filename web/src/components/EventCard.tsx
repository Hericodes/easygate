import Link from "next/link";
import EventCover from "./EventCover";
import { FlameIcon, MapPinIcon } from "./icons";
import { availability, categoryMeta, dateParts, lowestPrice, naira, soonLabel } from "@/lib/format";

export type EventCardData = {
  slug: string;
  title: string;
  category: string;
  venue: string;
  startsAt: Date;
  imageUrl: string | null;
  ticketTypes: { priceKobo: number; quantity: number; sold: number }[];
};

/**
 * An event in a list: the flyer (shown whole) with a date stamp pinned to it, then the title, venue,
 * price and how many are going. One small tag on the flyer when it matters (sold out, few left, today).
 */
export default function EventCard({ event, index = 0 }: { event: EventCardData; index?: number }) {
  const cat = categoryMeta(event.category);
  const d = dateParts(event.startsAt);
  const { left, soldOut, sellingFast } = availability(event.ticketTypes);
  const price = lowestPrice(event.ticketTypes);
  const going = event.ticketTypes.reduce((n, t) => n + t.sold, 0);
  const soon = soonLabel(event.startsAt);
  const tag = soldOut
    ? { text: "Sold out", cls: "bg-ink text-page" }
    : sellingFast
      ? { text: left <= 20 ? `Only ${left} left` : "Selling fast", cls: "bg-hot text-white" }
      : soon === "Today" || soon === "Tomorrow"
        ? { text: soon, cls: "bg-brand-600 text-white" }
        : null;

  return (
    <Link
      href={`/events/${event.slug}`}
      className="group animate-fade-up flex flex-col rounded-2xl transition duration-300 [@media(hover:hover)]:hover:-translate-y-1"
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      <div className="festive-card relative aspect-[4/5] overflow-hidden rounded-2xl border border-ink/10 bg-ink transition-shadow duration-300 [@media(hover:hover)]:group-hover:shadow-[var(--shadow-lift)]">
        <div className="h-full w-full transition duration-500 ease-out [@media(hover:hover)]:group-hover:scale-[1.03]">
          <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="md" showCategory={false} />
        </div>

        {/* Date stamp, like a ticket stub pinned to the poster. */}
        <span className="festive-pin absolute left-2 top-2 z-10 flex w-11 flex-col items-center overflow-hidden rounded-lg bg-paper text-center shadow-sm sm:left-3 sm:top-3 sm:w-12">
          <span className="w-full bg-brand-600 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white sm:text-[10px]">{d.month}</span>
          <span className="py-0.5 font-display text-lg font-semibold leading-tight text-ink sm:text-xl">{d.day}</span>
        </span>

        {tag && (
          <span className={`festive-pin absolute right-2 top-2 z-10 rounded-full px-2 py-1 text-[10.5px] font-semibold sm:right-3 sm:top-3 sm:text-[11px] ${tag.cls}`}>
            {tag.text}
          </span>
        )}
        {soldOut && <div aria-hidden className="absolute inset-0 bg-page/40" />}
      </div>

      <div className="flex flex-1 flex-col px-0.5 pt-3">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.hex[0] }} />
          {cat.label} · {d.weekday} {d.time}
        </p>
        <h3 className="mt-1.5 line-clamp-2 font-display text-[17px] font-semibold leading-snug text-ink transition-colors group-hover:text-brand-600 sm:text-lg">
          {event.title}
        </h3>
        <p className="mt-1 flex items-center gap-1 truncate text-[13px] text-muted">
          <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{event.venue}</span>
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-3">
          <span
            className={`rounded-full px-2.5 py-1 text-[13px] font-semibold ${
              soldOut ? "bg-sand text-muted" : price === 0 ? "bg-[#dfe9e2] text-pine" : "bg-ink text-page"
            }`}
          >
            {soldOut ? "Sold out" : price === 0 ? "Free" : `From ${naira(price)}`}
          </span>
          {going >= 5 && !soldOut && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
              <FlameIcon className="h-3.5 w-3.5 text-hot" /> {going} going
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
