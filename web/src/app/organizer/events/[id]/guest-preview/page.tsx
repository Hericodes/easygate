import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import { hasEnded } from "@/lib/format";
import { googleCalendarUrl } from "@/lib/calendar";
import GuestEventSummary from "@/components/GuestEventSummary";
import { GuestMeetingCard } from "@/components/GuestMeetingCard";
import EventToolHeader from "@/components/EventToolHeader";
import { CircleCheckIcon } from "@/components/icons";
import GuestMaterials from "@/components/GuestMaterials";
import { guestMaterials } from "@/lib/materials";

export const dynamic = "force-dynamic";

/** What a registered guest's page looks like, for the organizer. */
export default async function GuestPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, user } = await requireOwnEvent(id);
  if (event.access === "PUBLIC") redirect(`/organizer/events/${id}`);
  const [organizer, info] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: event.organizerId }, select: { name: true, avatarUrl: true } }),
    prisma.eventGuestInfo.findUnique({ where: { eventId: id } }),
  ]);
  const materials = await guestMaterials(event);

  return (
    <div className="space-y-6">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Preview guest page"
        intro="This is what guests see right now after they register. Items you've scheduled show as locked until their time. Each guest has their own private link, sent to their email."
      />
      <div className="rounded-3xl border-2 border-dashed border-line p-4 sm:p-6">
        <GuestEventSummary
          event={{ ...event, organizer }}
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
            meetingUrl={info?.meetingUrl ?? null}
            calendar={{ google: googleCalendarUrl(event, "Join from your guest page."), ics: "#" }}
            guest={{ name: user.name, email: user.email, ticket: null }}
          />
          <GuestMaterials items={materials} fileHref={(mid) => `/api/organizer/events/${id}/materials/${mid}/file`} />
        </GuestEventSummary>
      </div>
    </div>
  );
}
