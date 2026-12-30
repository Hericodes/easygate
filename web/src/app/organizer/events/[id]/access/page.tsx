import { redirect } from "next/navigation";
import { requireOwnEvent } from "@/lib/organizer";
import { hasEnded } from "@/lib/format";
import { listAccessCodes, listInvites, sharedLink } from "@/lib/event-access";
import EventToolHeader from "@/components/EventToolHeader";
import AccessPanel from "@/components/AccessPanel";

export const dynamic = "force-dynamic";

const INTRO = {
  PERSONAL: "Add your guests' emails. Each gets their own link that registers one person. You can cancel or replace any link.",
  SHARED: "One link for everyone you want to invite. Post it in your group chat; switch it off or replace it any time.",
  CODE: "Anyone can see the event page, but only people with a code can register. Give different groups different codes to see who came from where.",
} as const;

/** Invite links for a private event, or access codes for a code-only one. */
export default async function AccessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  if (event.access === "PUBLIC") redirect(`/organizer/events/${id}`);
  const mode = event.access === "CODE" ? "CODE" : event.linkMode === "SHARED" ? "SHARED" : "PERSONAL";
  const closed = Boolean(event.cancelledAt) || hasEnded(event);
  const initial =
    mode === "CODE" ? { codes: await listAccessCodes(id) } : mode === "SHARED" ? { shared: await sharedLink(id) } : { invites: await listInvites(id) };

  return (
    <div className="space-y-5">
      <EventToolHeader eventId={id} eventTitle={event.title} title={mode === "CODE" ? "Access codes" : "Invite links"} intro={INTRO[mode]} />
      {closed ? (
        <p className="card p-5 text-sm text-muted">This event is {event.cancelledAt ? "cancelled" : "over"}, so nobody new can register.</p>
      ) : (
        <AccessPanel eventId={id} slug={event.slug} mode={mode} initial={initial} />
      )}
    </div>
  );
}
