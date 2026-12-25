import { prisma } from "@/lib/db";
import { requireOwnEvent } from "@/lib/organizer";
import EventToolHeader from "@/components/EventToolHeader";

export const dynamic = "force-dynamic";

/** Everyone holding a ticket for the event, newest first, with whether they've been checked in. */
export default async function AttendeesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { event } = await requireOwnEvent(id);
  const tickets = await prisma.ticket.findMany({
    where: { eventId: id },
    include: { user: { select: { name: true, email: true } }, ticketType: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const valid = tickets.filter((t) => !t.voidedAt);
  const checkedIn = valid.filter((t) => t.checkedInAt).length;

  return (
    <div className="space-y-5">
      <EventToolHeader
        eventId={id}
        eventTitle={event.title}
        title="Attendees"
        intro={
          valid.length
            ? `${valid.length.toLocaleString()} ticket${valid.length === 1 ? "" : "s"}, ${checkedIn.toLocaleString()} checked in so far.`
            : "Everyone who gets a ticket shows up here."
        }
      />

      <div className="card overflow-x-auto">
        {tickets.length === 0 ? (
          <p className="p-6 text-sm text-muted">No tickets sold yet. Share your event link to get going.</p>
        ) : (
          <>
            <ul className="divide-y divide-line sm:hidden">
              {tickets.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.user.name}</p>
                    <p className="truncate text-xs text-muted">{t.user.email}</p>
                    <p className="mt-1 text-xs text-muted">
                      {t.ticketType.name} · <span className="font-mono">{t.code}</span>
                    </p>
                  </div>
                  <AttendeeStatus checkedIn={Boolean(t.checkedInAt)} voided={Boolean(t.voidedAt)} />
                </li>
              ))}
            </ul>
            <table className="hidden w-full min-w-[560px] text-sm sm:table">
              <thead className="text-left text-xs uppercase text-muted">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Ticket</th>
                  <th className="p-4">Code</th>
                  <th className="p-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="p-4">
                      <p className="font-medium">{t.user.name}</p>
                      <p className="text-xs text-muted">{t.user.email}</p>
                    </td>
                    <td className="p-4">{t.ticketType.name}</td>
                    <td className="p-4 font-mono text-xs">{t.code}</td>
                    <td className="p-4">
                      <AttendeeStatus checkedIn={Boolean(t.checkedInAt)} voided={Boolean(t.voidedAt)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}

function AttendeeStatus({ checkedIn, voided }: { checkedIn: boolean; voided: boolean }) {
  if (voided) return <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Refunded</span>;
  if (checkedIn) return <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Checked in</span>;
  return <span className="shrink-0 rounded-full bg-sand px-2.5 py-1 text-xs font-semibold text-muted">Not yet</span>;
}
