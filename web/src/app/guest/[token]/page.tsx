import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { registrationByToken } from "@/lib/guests";
import { hasEnded } from "@/lib/format";
import { googleCalendarUrl } from "@/lib/calendar";
import { siteUrl } from "@/lib/site";
import GuestEventSummary from "@/components/GuestEventSummary";
import { GuestMeetingCard } from "@/components/GuestMeetingCard";
import { CircleCheckIcon, StarIcon } from "@/components/icons";
import GuestMaterials from "@/components/GuestMaterials";
import { guestMaterials } from "@/lib/materials";

export const dynamic = "force-dynamic";

/** Private to one guest: kept out of search engines, and the token never reaches the meeting site as a Referer. */
export const metadata: Metadata = {
  title: "Your guest page · Look4Event",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * A registered guest's page: the event, the Join meeting button and Add to calendar. Only the server decides
 * what's here: removed guests and wrong links get "This event is not available".
 */
export default async function GuestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const reg = await registrationByToken(token);
  if (!reg) notFound();
  const event = reg.event;
  const pageUrl = `${siteUrl()}/guest/${token}`;
  const materials = event.cancelledAt ? [] : await guestMaterials(event);

  return (
    <GuestEventSummary
      event={event}
      whereNote="Join with the button below."
      badge={
        <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
          <CircleCheckIcon className="h-3.5 w-3.5" /> You&apos;re registered
        </p>
      }
    >
      <GuestMeetingCard
        state={event.cancelledAt ? "cancelled" : hasEnded(event) ? "ended" : "upcoming"}
        cancelReason={event.cancelReason}
        meetingUrl={event.guestInfo?.meetingUrl ?? null}
        calendar={{ google: googleCalendarUrl(event, `Join from your guest page: ${pageUrl}`), ics: `/guest/${token}/calendar` }}
        guest={{ name: reg.name, email: reg.email, ticket: event.ticketTypes.length > 1 ? reg.ticketType.name : null }}
      />
      <GuestMaterials items={materials} fileHref={(id) => `/guest/${token}/files/${id}`} />
      {!event.cancelledAt && (
        <section className="card mt-6 flex gap-3 p-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <StarIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 text-sm text-muted">
            <h2 className="font-bold text-ink">Save this page</h2>
            <p className="mt-1">
              Bookmark it: it&apos;s your way back in. Every email we send you about this event has a button to it too, and adding
              the event to your calendar saves the link there.
            </p>
            <p className="mt-1">
              Lost it? Go to <span className="font-semibold text-ink">look4event.com/guest</span> and we&apos;ll email it to you again.
              Please don&apos;t share it: it only works for you.
            </p>
          </div>
        </section>
      )}
    </GuestEventSummary>
  );
}
