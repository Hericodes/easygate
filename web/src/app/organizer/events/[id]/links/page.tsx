import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import { siteUrl } from "@/lib/site";
import EventToolHeader from "@/components/EventToolHeader";
import TrackingLinksPanel from "@/components/TrackingLinksPanel";

export const dynamic = "force-dynamic";

/** Share links per channel, with the clicks, tickets and earnings each one brought. */
export default async function ShareLinksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  const [links, sales] = await Promise.all([
    prisma.trackingLink.findMany({ where: { eventId: id }, orderBy: { createdAt: "asc" } }),
    prisma.order.groupBy({
      by: ["source"],
      where: { eventId: id, status: "PAID", source: { not: null } },
      _sum: { quantity: true, amountKobo: true, feeKobo: true },
      _count: true,
    }),
  ]);
  const bySource = new Map(sales.map((s) => [s.source, s]));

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
        initial={links.map((l) => ({
          ...l,
          orders: bySource.get(l.code)?._count ?? 0,
          tickets: bySource.get(l.code)?._sum.quantity ?? 0,
          revenueKobo: (bySource.get(l.code)?._sum.amountKobo ?? 0) - (bySource.get(l.code)?._sum.feeKobo ?? 0),
        }))}
      />
    </div>
  );
}
