import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import { hasEnded } from "@/lib/format";
import EventToolHeader from "@/components/EventToolHeader";
import CancelEventPanel from "@/components/CancelEventPanel";
import { ChevronRightIcon, PencilIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/** Changing the event's details, and cancelling it. */
export default async function EventSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  const cancelled = Boolean(event.cancelledAt);
  const ended = hasEnded(event);
  const paidOrders = await prisma.order.count({ where: { eventId: id, status: "PAID" } });

  return (
    <div className="space-y-5">
      <EventToolHeader eventId={id} eventTitle={event.title} title="Edit or cancel" intro="Change your event's details, or call it off." />
      {cancelled || ended ? (
        <p className="card p-5 text-sm text-muted">This event is {cancelled ? "cancelled" : "over"}, so it can&apos;t be changed any more.</p>
      ) : (
        <>
          <Link href={`/organizer/events/${id}/edit`} className="card group flex items-center gap-4 p-5 transition-colors hover:bg-brand-50/50">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sand text-ink">
              <PencilIcon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink">Edit event details</span>
              <span className="block text-sm text-muted">Title, flyer, date, venue, description and tickets. Ticket holders are emailed if the date, time or venue changes.</span>
            </span>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#c9bba6] group-hover:text-brand-600" />
          </Link>
          <CancelEventPanel eventId={id} paidOrders={paidOrders} title={event.title} />
        </>
      )}
    </div>
  );
}
