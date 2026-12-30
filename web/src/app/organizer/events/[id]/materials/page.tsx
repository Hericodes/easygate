import { redirect } from "next/navigation";
import { requireOwnEvent } from "@/lib/organizer";
import { filesEnabled, maxMaterialBytes, organizerMaterials } from "@/lib/materials";
import EventToolHeader from "@/components/EventToolHeader";
import MaterialsPanel from "@/components/MaterialsPanel";
import NotifyGuestsCard from "@/components/NotifyGuestsCard";
import { prisma } from "@/lib/db";
import { guestEmailSummary } from "@/lib/guest-emails";

export const dynamic = "force-dynamic";

/** What registered guests get beside the meeting link: files, links and instructions. */
export default async function MaterialsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  if (event.access === "PUBLIC") redirect(`/organizer/events/${id}`);
  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Guest materials"
        intro="Slides, documents, links and instructions for your guests. Only registered guests see them, on their guest page. You can choose when each one appears."
      />
      <MaterialsPanel eventId={id} initial={await organizerMaterials(event)} filesEnabled={filesEnabled()} maxBytes={maxMaterialBytes()} />
      {!event.cancelledAt && (
        <NotifyGuestsCard
          eventId={id}
          guests={await prisma.registration.count({ where: { eventId: id, status: "CONFIRMED" } })}
          lastSentAt={(await guestEmailSummary(id)).lastMaterialsEmailAt}
        />
      )}
    </div>
  );
}
