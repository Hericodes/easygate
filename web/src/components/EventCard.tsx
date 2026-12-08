import Link from "next/link";
import EventCover from "./EventCover";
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
 * An event in a list: the flyer (shown whole), then the date, title, venue and price,
 * set like a listing in a magazine. One small tag on the flyer when it matters (sold out, few left, today).
 */
export default function EventCard({ event, index = 0 }: { event: EventCardData; index?: number }) {
  const cat = categoryMeta(event.category);
  const d = dateParts(event.startsAt);
  const { left, soldOut, sellingFast } = availability(event.ticketTypes);
  const price = lowestPrice(event.ticketTypes);
  const soon = soonLabel(event.startsAt);
  const tag = soldOut
    ? { text: "Sold out", cls: "bg-ink text-page" }
    : sellingFast
      ? { text: left <= 20 ? `${left} left` : "Selling fast", cls: "bg-hot text-white" }
      : soon === "Today" || soon === "Tomorrow"
        ? { text: soon, cls: "bg-paper text-ink" }
        : null;

  return (
    <Link
      href={`/events/${event.slug}`}
      className="group animate-fade-up flex flex-col"
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-ink/10 bg-ink">
        <div className="h-full w-full transition duration-500 ease-out [@media(hover:hover)]:group-hover:scale-[1.03]">
          <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="md" />
        </div>
        {tag && (
          <span className={`absolute left-2 top-2 rounded-md px-2 py-1 text-[11px] font-semibold sm:left-3 sm:top-3 ${tag.cls}`}>
            {tag.text}
          </span>
        )}
        {soldOut && <div aria-hidden className="absolute inset-0 bg-page/40" />}
      </div>

      <div className="flex flex-1 flex-col pt-3">
        <p className="eyebrow text-[10.5px] sm:text-[11px]">
          <span className="text-ink">
            {d.weekday} {d.day} {d.month}
          </span>{" "}
          · {d.time}
        </p>
        <h3 className="mt-1.5 line-clamp-2 font-display text-[17px] font-semibold leading-snug text-ink transition-colors group-hover:text-brand-600 sm:text-lg">
          {event.title}
        </h3>
        <p className="mt-1 truncate text-[13px] text-muted">
          {cat.label} · {event.venue}
        </p>
        <p className="mt-auto pt-2.5 text-sm font-semibold text-ink">
          {soldOut ? (
            <span className="text-muted">Sold out</span>
          ) : price === 0 ? (
            "Free"
          ) : (
            <>
              <span className="font-normal text-muted">From </span>
              {naira(price)}
            </>
          )}
        </p>
      </div>
    </Link>
  );
}
