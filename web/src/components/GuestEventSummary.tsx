import Avatar from "./Avatar";
import EventCover from "./EventCover";
import { dateParts } from "@/lib/format";
import { CalendarIcon, GlobeIcon } from "./icons";

/**
 * The basic details anyone with access sees before registering: cover, title, date and time, organizer, "Online"
 * and the description. Never the meeting link.
 */
export default function GuestEventSummary({
  event,
  badge,
  whereNote = "Registered guests get the meeting link.",
  children,
}: {
  event: {
    title: string;
    description: string;
    category: string;
    imageUrl: string | null;
    startsAt: Date;
    endsAt: Date | null;
    organizer: { name: string; avatarUrl: string | null };
  };
  badge?: React.ReactNode;
  whereNote?: string;
  /** The register form, guest actions or a state message, under the details. */
  children?: React.ReactNode;
}) {
  const start = dateParts(event.startsAt);
  const end = event.endsAt ? dateParts(event.endsAt) : null;
  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
      <div className="lg:sticky lg:top-24 lg:self-start">
        {/* Short on phones, so the form or the Join button is near the top. */}
        <div className="relative mx-auto aspect-[16/10] max-w-[420px] overflow-hidden rounded-2xl border border-ink/10 bg-ink sm:aspect-[4/5]">
          <EventCover title={event.title} category={event.category} imageUrl={event.imageUrl} size="lg" />
        </div>
      </div>
      <article className="min-w-0">
        {badge}
        <h1 className="mt-3 text-3xl font-medium leading-[1.05] sm:text-5xl">{event.title}</h1>
        <div className="mt-5 flex items-center gap-3">
          <Avatar name={event.organizer.name} src={event.organizer.avatarUrl} size="sm" />
          <p className="text-sm text-muted">
            by <span className="font-semibold text-ink">{event.organizer.name}</span>
          </p>
        </div>
        <dl className="mt-6 divide-y divide-line border-y border-line">
          <div className="flex gap-4 py-4">
            <CalendarIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
            <div>
              <dt className="eyebrow">When</dt>
              <dd className="mt-1 font-semibold text-ink">
                {start.weekday}, {start.day} {start.month} {start.year}
              </dd>
              <dd className="text-sm text-muted">{end ? `${start.time} – ${end.time}` : `Starts at ${start.time}`} (Nigerian time)</dd>
            </div>
          </div>
          <div className="flex gap-4 py-4">
            <GlobeIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
            <div>
              <dt className="eyebrow">Where</dt>
              <dd className="mt-1 font-semibold text-ink">Online</dd>
              <dd className="text-sm text-muted">{whereNote}</dd>
            </div>
          </div>
        </dl>
        <div className="mt-8">{children}</div>
        <section className="mt-10">
          <h2 className="text-2xl font-medium">About this event</h2>
          <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-ink/80">{event.description}</p>
        </section>
      </article>
    </div>
  );
}

/** "Registration is full", "This event has ended"… in place of the form. */
export function GuestStateCard({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <h2 className="text-xl font-medium">{title}</h2>
      <p className="mt-1 text-sm text-muted">{text}</p>
      {children}
    </div>
  );
}
