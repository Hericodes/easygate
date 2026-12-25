import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import EventToolHeader from "@/components/EventToolHeader";
import StaffPanel from "@/components/StaffPanel";

export const dynamic = "force-dynamic";

/** People who can scan tickets at the gate for this event. */
export default async function DoorStaffPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  const staff = await prisma.eventStaff.findMany({
    where: { eventId: id },
    orderBy: { createdAt: "asc" },
    select: { id: true, user: { select: { id: true, name: true, email: true } } },
  });

  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Door staff"
        intro="Friends who scan tickets at the gate. They only get the scanner for this event, not your sales or guests' emails."
      />
      <StaffPanel eventId={id} initial={staff} />
    </div>
  );
}
