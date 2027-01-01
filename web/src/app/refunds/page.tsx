import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Refund policy · Look4Event" };

// Plain-language draft written to match how the site actually behaves. Have a lawyer review it before relying on it.
export default function RefundsPage() {
  return (
    <LegalPage title="Refund policy" updated="22 December 2026">
      <p>
        {SITE.name} sells tickets on behalf of event organizers. This page explains when you get your money back. Paid
        tickets are paid through Avenz Lab, our payment partner, and refunds go back to the card or bank account you paid with. A refund always
        returns <strong>everything you paid, including the service fee</strong>.
      </p>

      <h2>You are refunded automatically when</h2>
      <ul>
        <li>
          <strong>The event is cancelled.</strong> Everyone who paid gets a full refund, and an email telling them so.
        </li>
        <li>
          <strong>Tickets sold out while you were paying.</strong> If your payment arrives after the last ticket is gone
          (for example, your reservation ran out), we refund it in full.
        </li>
        <li>
          <strong>You were charged twice</strong> for the same order. Contact us with the order reference and we refund the
          extra charge.
        </li>
      </ul>

      <h2>If the event changes</h2>
      <p>
        If the organizer changes the date, time or venue after you bought your ticket, we email you, and an{" "}
        <strong>Ask for a refund</strong> button appears on your ticket and in <Link href="/tickets/history">Ticket history</Link>.
        You can use it until the event starts, as long as none of the tickets in that order have been used or sent to someone
        else. A refund covers the whole order. We review each request, usually within a day, and email you the answer; your
        tickets keep working until then.
      </p>
      <p>
        Tickets are not otherwise refundable because you changed your mind or couldn&apos;t attend. You can{" "}
        <strong>send your ticket to a friend</strong> instead, for free, from the ticket page.
      </p>
      <p>Tickets that have already been scanned at the gate are not normally refunded.</p>

      <h2>Private and code-only online events</h2>
      <p>
        If you paid for a place at one of these, the same rules apply: you&apos;re refunded automatically if the event is
        cancelled, and you can ask for a refund if the start time changes. If the organizer removes you from the guest list
        before the event ends, you&apos;re refunded in full. Once a refund starts, your guest page and the meeting link stop
        working.
      </p>

      <h2>How long it takes</h2>
      <p>
        Once a refund is approved we send it to our payment partner immediately. Your bank usually shows it within 10 working days.
        You can follow the status in <Link href="/tickets/history">Order history</Link>: it says <em>Refund on its way</em>{" "}
        until the refund is confirmed, then <em>Refunded</em>. A refunded ticket no longer works at the gate.
      </p>

      <h2>Free tickets</h2>
      <p>There is nothing to refund on a free ticket. If you can&apos;t go, send it to a friend so the place isn&apos;t wasted.</p>

      <h2>Contact</h2>
      <p>
        Questions about a refund: use the <Link href="/help">Help page</Link> or write to{" "}
        <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. Include your order reference.
      </p>
    </LegalPage>
  );
}
