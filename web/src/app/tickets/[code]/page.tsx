import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTicketPage } from "@/lib/user-tickets";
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

  const page = await getTicketPage(user, code);
  if (!page) notFound();
  // A ticket you sent to a friend: say where it went instead of "not found".
  if (page.sent) {
    return (
      <SimpleCard
        title="You sent this ticket"
        text={`Your ${page.sent.title} ticket now belongs to ${page.sent.to}. Its old QR code no longer works.`}
      >
        <Link href="/tickets" className="btn-primary w-full py-3">
          My tickets
        </Link>
      </SimpleCard>
    );
  }
  const { ticket } = page;
  const { valid, order } = ticket;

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
            {ticket.refundReason ? `${ticket.refundReason}.` : ""}
          </p>
        </div>
      )}

      <QRCodeTicket
        code={ticket.code}
        qr={ticket.qr}
        holder={ticket.holder}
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
      {valid && order?.refundAskStatus === "PENDING" && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You asked for a refund. We&apos;ll email you our answer; this ticket keeps working until then.
        </p>
      )}
      {valid && order?.refundAskStatus === "DECLINED" && (
        <p className="rounded-xl bg-sand/60 px-4 py-3 text-sm text-ink">
          Your refund request was declined{order.refundAskNote ? `: ${order.refundAskNote}` : "."} You can still send the ticket to a friend.
        </p>
      )}
      {valid && order?.canAskForRefund && (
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
