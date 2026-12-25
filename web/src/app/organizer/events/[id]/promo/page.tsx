import { requireOwnEvent } from "@/lib/organizer";
import { hasEnded } from "@/lib/format";
import { promoCodesWithUsage } from "@/lib/promo";
import EventToolHeader from "@/components/EventToolHeader";
import PromoCodesPanel from "@/components/PromoCodesPanel";

export const dynamic = "force-dynamic";

/** Discount codes for the event's paid tickets. */
export default async function PromoCodesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  const paidTypes = event.ticketTypes.filter((t) => t.priceKobo > 0).map((t) => ({ id: t.id, name: t.name }));
  const closed = Boolean(event.cancelledAt) || hasEnded(event);

  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Promo codes"
        intro="Give buyers a discount, e.g. EARLYBIRD for 20% off. Buyers type the code at checkout. The discount comes off your ticket price."
      />
      {!paidTypes.length ? (
        <p className="card p-5 text-sm text-muted">Promo codes are for paid tickets, and this event&apos;s tickets are all free.</p>
      ) : closed ? (
        <p className="card p-5 text-sm text-muted">This event is {event.cancelledAt ? "cancelled" : "over"}, so its promo codes can&apos;t be used any more.</p>
      ) : (
        <PromoCodesPanel eventId={id} paidTypes={paidTypes} initial={await promoCodesWithUsage(id)} />
      )}
    </div>
  );
}
