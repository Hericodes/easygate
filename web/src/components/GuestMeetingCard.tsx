import { CalendarIcon, DownloadIcon, LockIcon, VideoIcon } from "./icons";

/** The top of a guest's page: Join meeting, Add to calendar, and who they're registered as. */
export function GuestMeetingCard({
  state,
  cancelReason,
  meetingUrl,
  calendar,
  guest,
}: {
  state: "upcoming" | "ended" | "cancelled";
  cancelReason: string | null;
  meetingUrl: string | null;
  calendar: { google: string; ics: string };
  guest: { name: string; email: string; ticket: string | null };
}) {
  if (state === "cancelled") {
    return (
      <div className="card p-5 ring-1 ring-red-200">
        <h2 className="text-xl font-medium text-red-800">This event has been cancelled</h2>
        <p className="mt-1 text-sm text-muted">{cancelReason ? `${cancelReason}.` : "The organizer called it off."}</p>
      </div>
    );
  }
  if (state === "ended") {
    return (
      <div className="card p-5">
        <h2 className="text-xl font-medium">This event has ended</h2>
        <p className="mt-1 text-sm text-muted">Thanks for registering.</p>
      </div>
    );
  }
  return (
    <div className="card space-y-4 p-5">
      {meetingUrl ? (
        <a href={meetingUrl} target="_blank" rel="noopener noreferrer" className="btn-primary w-full py-3.5 text-base">
          <VideoIcon className="h-5 w-5" /> Join meeting
        </a>
      ) : (
        <p className="rounded-xl bg-page px-4 py-3 text-sm text-muted ring-1 ring-line">
          The organizer hasn&apos;t added the meeting link yet. It will appear here; check back closer to the time.
        </p>
      )}
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          <CalendarIcon className="h-3.5 w-3.5" /> Add to calendar
        </p>
        <div className="mt-2 flex gap-2">
          <a href={calendar.google} target="_blank" rel="noopener noreferrer" className="btn-ghost flex-1 whitespace-nowrap px-3">
            Google
          </a>
          <a href={calendar.ics} className="btn-ghost flex-1 whitespace-nowrap px-3">
            <DownloadIcon className="h-4 w-4" /> Apple / Outlook
          </a>
        </div>
      </div>
      <div className="border-t border-line pt-3 text-sm">
        <p className="text-muted">
          Registered as <span className="font-semibold text-ink">{guest.name}</span> · {guest.email}
          {guest.ticket && <> · {guest.ticket}</>}
        </p>
        <p className="mt-2 flex items-start gap-2 text-xs text-muted">
          <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> This page is just for you. Don&apos;t share its link: anyone with it can see the meeting link.
        </p>
      </div>
    </div>
  );
}
