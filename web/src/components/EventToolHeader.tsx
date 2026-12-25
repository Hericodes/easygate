import Link from "next/link";
import { ChevronLeftIcon } from "./icons";

/** The top of one of an event's tool pages (attendees, share links…): back to the event, then what this page is for. */
export default function EventToolHeader({ eventId, eventTitle, title, intro }: { eventId: string; eventTitle: string; title: string; intro: string }) {
  return (
    <div>
      <Link
        href={`/organizer/events/${eventId}`}
        className="inline-flex max-w-full items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600"
      >
        <ChevronLeftIcon className="h-4 w-4 shrink-0" strokeWidth={2.4} /> <span className="truncate">{eventTitle}</span>
      </Link>
      <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{intro}</p>
    </div>
  );
}
