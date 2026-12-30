import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { registrationByToken } from "@/lib/guests";
import { hasEnded } from "@/lib/format";
import { googleCalendarUrl } from "@/lib/calendar";
import { siteUrl } from "@/lib/site";
import GuestEventSummary from "@/components/GuestEventSummary";
import { GuestMeetingCard } from "@/components/GuestMeetingCard";
import { CircleCheckIcon } from "@/components/icons";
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
    </GuestEventSummary>
  );
}
