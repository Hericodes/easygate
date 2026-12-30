import Link from "next/link";
import EventCover from "./EventCover";
import { ArrowRightIcon, CalendarIcon, VideoIcon } from "./icons";
import { dateParts } from "@/lib/format";
import type { AccountGuestEvent } from "@/lib/guests";

/** A private or code-only event you're registered for, in My Tickets. Opens your guest page. */
export default function GuestEventCard({ item, index = 0 }: { item: AccountGuestEvent; index?: number }) {
  const d = dateParts(item.startsAt);
  const [cls, label] = item.cancelled
    ? ["bg-red-50 text-red-700", "Cancelled"]
    : item.ended
      ? ["bg-sand text-muted", "Event ended"]
      : ["bg-emerald-50 text-emerald-700", "Registered"];

  return (
    <Link
      href={item.guestPath}
      className="card group animate-fade-up flex gap-4 p-3 transition-colors [@media(hover:hover)]:hover:border-[#cfc1ab]"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
    >
      <div className="relative min-h-[112px] w-[96px] shrink-0 self-stretch overflow-hidden rounded-lg sm:w-[120px]">
        <EventCover title={item.title} category={item.category} imageUrl={item.imageUrl} size="sm" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col py-1 pr-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
            {!item.cancelled && !item.ended && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
            {label}
          </span>
          <span className="rounded-md bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink">Online</span>
        </div>
        <h3 className="mt-1.5 line-clamp-2 font-display text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-brand-600">
          {item.title}
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted">
          <CalendarIcon className="h-3.5 w-3.5 shrink-0" /> {d.weekday}, {d.day} {d.month} • {d.time}
        </p>
        <p className="mt-0.5 truncate text-[12.5px] text-muted">by {item.organizerName}</p>
        <div className="mt-auto flex items-center justify-end gap-2 pt-2">
          <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-ink">
            <VideoIcon className="h-3.5 w-3.5" /> Open guest page{" "}
            <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2.4} />
          </span>
        </div>
      </div>
    </Link>
  );
}
