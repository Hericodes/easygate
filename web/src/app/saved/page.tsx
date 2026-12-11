import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasEnded } from "@/lib/format";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import EventGrid from "@/components/EventGrid";
import { HeartIcon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Saved · Look4Event", robots: { index: false } };

/** Events you saved (soonest first) and organizers you follow. */
export default async function SavedPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/saved");

  const [saved, following] = await Promise.all([
    prisma.savedEvent.findMany({
      where: { userId: user.id, event: { status: "APPROVED", published: true } },
      include: { event: { include: { ticketTypes: { select: { priceKobo: true, quantity: true, sold: true, held: true } } } } },
      orderBy: { event: { startsAt: "asc" } },
    }),
    prisma.follow.findMany({
      where: { followerId: user.id },
      orderBy: { createdAt: "desc" },
      select: { organizer: { select: { id: true, name: true, avatarUrl: true } } },
    }),
  ]);
  const upcoming = saved.map((s) => s.event).filter((e) => !hasEnded(e) && !e.cancelledAt);

  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Saved events</h1>
        <p className="mt-1 text-sm text-muted">Tap the heart on any event to keep it here.</p>
        <div className="mt-6">
          <EventGrid
            events={upcoming}
            empty={
              <EmptyState icon={<HeartIcon className="h-6 w-6" />} title="Nothing saved yet" text="Save events you're thinking about, then come back when you're ready.">
                <Link href="/events" className="btn-primary">
                  Find events
                </Link>
              </EmptyState>
            }
          />
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-medium">Organizers you follow</h2>
        <p className="mt-1 text-sm text-muted">You get an email when they announce a new event.</p>
        {following.length === 0 ? (
          <p className="mt-4 text-sm text-muted">You don&apos;t follow anyone yet. Tap Follow on an event page.</p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-3">
            {following.map(({ organizer: o }) => (
              <li key={o.id}>
                <Link href={`/organizers/${o.id}`} className="card flex items-center gap-3 px-4 py-3 transition-colors hover:border-[#cfc1ab]">
                  <Avatar name={o.name} src={o.avatarUrl} size="sm" />
                  <span className="font-semibold text-ink">{o.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
