import { shareLinks } from "@/lib/event-tools";
import { requireOwnEvent } from "@/lib/organizer";
import { siteUrl } from "@/lib/site";
import EventToolHeader from "@/components/EventToolHeader";
import TrackingLinksPanel from "@/components/TrackingLinksPanel";

export const dynamic = "force-dynamic";

/** Share links per channel, with the clicks, tickets and earnings each one brought. */
export default async function ShareLinksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Share links"
        intro="Make one link per place you post (Instagram, a WhatsApp group, a friend promoting for you) to see which one brings buyers."
      />
      <TrackingLinksPanel
        eventId={id}
        origin={siteUrl()}
        initial={await shareLinks(id)}
      />
    </div>
  );
}
