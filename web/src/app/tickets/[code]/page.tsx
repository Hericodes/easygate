import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasEnded } from "@/lib/format";
import { ASK_INCLUDE, canAskForRefund } from "@/lib/refund-requests";
import QRCodeTicket from "@/components/QRCodeTicket";
import RefundAskButton from "@/components/RefundAskButton";
import SimpleCard from "@/components/SimpleCard";
import TransferTicket from "@/components/TransferTicket";
import { AlertIcon, ChevronLeftIcon, DownloadIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/tickets/${code}`)}`);

  const ticket = await prisma.ticket.findUnique({
    where: { code },
    include: {
      event: { select: { title: true, slug: true, venue: true, startsAt: true, endsAt: true, cancelledAt: true } },
      ticketType: { select: { name: true } },
      order: { include: ASK_INCLUDE },
    },
  });
  // Only the ticket's owner can see it.
  if (!ticket || ticket.userId !== user.id) {
    // A ticket you sent to a friend: say where it went instead of "not found".
    const sent = await prisma.ticketTransfer.findFirst({
      where: { oldCode: code, fromUserId: user.id },
      select: { createdAt: true, toUser: { select: { name: true } }, ticket: { select: { event: { select: { title: true } } } } },
    });
    if (!sent) notFound();
    return (
      <SimpleCard
        title="You sent this ticket"
        text={`Your ${sent.ticket.event.title} ticket now belongs to ${sent.toUser.name}. Its old QR code no longer works.`}
      >
        <Link href="/tickets" className="btn-primary w-full py-3">
          My tickets
        </Link>
      </SimpleCard>
    );
  }

  const qr = await QRCode.toDataURL(ticket.code, { margin: 1, width: 480 });
  const ended = hasEnded(ticket.event);
  const valid = !ticket.checkedInAt && !ticket.voidedAt && !ended && !ticket.event.cancelledAt;
  // Only the buyer can ask (someone who was sent the ticket didn't pay for it).
  const order = ticket.order;
  const canAsk = order.userId === user.id && canAskForRefund(order).ok;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/tickets" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
        <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> My Tickets
      </Link>

      {ticket.voidedAt && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">This ticket was refunded and no longer works. </span>
            {ticket.order.refundReason ? `${ticket.order.refundReason}.` : ""}
          </p>
        </div>
      )}

      <QRCodeTicket
        code={ticket.code}
        qr={qr}
        holder={user.name}
        ticketType={ticket.ticketType.name}
        checkedInAt={ticket.checkedInAt}
        event={ticket.event}
      />

      <div className="grid grid-cols-2 gap-3">
        {valid && (
          <a href={`/api/tickets/${ticket.code}/image`} download={`Look4Event-${ticket.code}.png`} className="btn-primary py-3">
            <DownloadIcon className="h-4 w-4" /> Save to phone
          </a>
        )}
        <Link href={`/events/${ticket.event.slug}`} className={`btn-ghost py-3 ${valid ? "" : "col-span-2"}`}>
          View event
        </Link>
      </div>
      {valid && (
        <>
          <p className="text-center text-xs text-muted">
            Tip: turn your screen brightness up at the gate. A saved copy works even without data.
          </p>
          <TransferTicket code={ticket.code} eventTitle={ticket.event.title} />
        </>
      )}
      {valid && order.userId === user.id && order.refundAskStatus === "PENDING" && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You asked for a refund. We&apos;ll email you our answer; this ticket keeps working until then.
        </p>
      )}
      {valid && order.userId === user.id && order.refundAskStatus === "DECLINED" && (
        <p className="rounded-xl bg-sand/60 px-4 py-3 text-sm text-ink">
          Your refund request was declined{order.refundAskNote ? `: ${order.refundAskNote}` : "."} You can still send the ticket to a friend.
        </p>
      )}
      {valid && canAsk && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-sm text-amber-900">
            <span className="font-semibold">This event changed after you bought your ticket.</span> If you can&apos;t make it anymore, you
            can ask for a refund before it starts.
            {order.quantity > 1 ? ` It covers your whole order (${order.quantity} tickets).` : ""}
          </p>
          <RefundAskButton reference={order.reference} amountKobo={order.amountKobo} />
        </div>
      )}
    </div>
  );
}
