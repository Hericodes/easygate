import Link from "next/link";
import { requireOwnEvent } from "@/lib/organizer";
import { hasEnded, toLagosInput } from "@/lib/format";
import { CAMPUSES } from "@/lib/campus";
import { isAdmin, publishesWithoutReview } from "@/lib/auth";
import { isAllFree } from "@/lib/pricing";
import { prisma } from "@/lib/db";
import { feePaidKobo } from "@/lib/activation";
import EmptyState from "@/components/EmptyState";
import EventForm from "@/components/EventForm";
import { CalendarIcon, ChevronLeftIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event, user } = await requireOwnEvent(id);
  // Mirrors updateEvent: no fee if already paid, or if the event was free before (and isn't waiting for the fee).
  const feeExempt = Boolean(event.activationPaidAt) || (isAllFree(event.ticketTypes) && event.status !== "UNPAID");
  const locked = event.cancelledAt ? "cancelled" : hasEnded(event) ? "ended" : null;
  const [paid, guestInfo, guests] = await Promise.all([
    feePaidKobo(id),
    prisma.eventGuestInfo.findUnique({ where: { eventId: id } }),
    prisma.registration.count({ where: { eventId: id, status: "CONFIRMED" } }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href={`/organizer/events/${id}`} className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> {event.title}
        </Link>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Edit event</h1>
        {event.status === "REJECTED" && (
          <p className="mt-2 text-sm text-muted">Saving sends the event back to an admin for review.</p>
        )}
      </div>
      {locked ? (
        <EmptyState
          icon={<CalendarIcon className="h-7 w-7" />}
          title={locked === "cancelled" ? "This event is cancelled" : "This event has ended"}
          text="It can no longer be edited."
        />
      ) : (
        <EventForm
          autoApprove={publishesWithoutReview(user)}
          noFee={isAdmin(user)}
          feeExempt={feeExempt}
          feePaidKobo={paid}
          initial={{
            id: event.id,
            title: event.title,
            description: event.description,
            category: event.category,
            campus: event.campus,
            venue: event.venue,
            startsAt: toLagosInput(event.startsAt),
            endsAt: toLagosInput(event.endsAt),
            imageUrl: event.imageUrl ?? "",
            maxPerUser: event.maxPerUser,
            ticketTypes: [...event.ticketTypes]
              .sort((a, b) => a.priceKobo - b.priceKobo)
              .map((t) => ({ id: t.id, name: t.name, priceNaira: t.priceKobo / 100, quantity: t.quantity, taken: t.sold + t.held })),
            access: event.access as "PUBLIC" | "CODE" | "PRIVATE",
            linkMode: event.linkMode as "PERSONAL" | "SHARED" | null,
            meetingUrl: guestInfo?.meetingUrl ?? "",
            registrationClosesAt: toLagosInput(event.registrationClosesAt),
            guestsNeedAccount: event.guestsNeedAccount,
            guests,
          }}
          campuses={CAMPUSES.map((c) => ({ code: c.code, name: c.name }))}
        />
      )}
    </div>
  );
}
