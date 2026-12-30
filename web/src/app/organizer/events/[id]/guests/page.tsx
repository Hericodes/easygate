import { redirect } from "next/navigation";
import { requireOwnEvent } from "@/lib/organizer";
import { listGuests } from "@/lib/event-access";
import EventToolHeader from "@/components/EventToolHeader";
import GuestsPanel from "@/components/GuestsPanel";
import GuestEmailsPanel from "@/components/GuestEmailsPanel";
import { guestEmailSummary } from "@/lib/guest-emails";

export const dynamic = "force-dynamic";

/** Who registered for a private or code-only event. */
export default async function GuestsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  if (event.access === "PUBLIC") redirect(`/organizer/events/${id}/attendees`);
  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Guests"
        intro="Everyone who registered. Removing a guest ends their access straight away. Guests never see each other's details."
      />
      <GuestsPanel eventId={id} initial={await listGuests(id)} />
      <GuestEmailsPanel eventId={id} initial={await guestEmailSummary(id)} />
    </div>
  );
}
