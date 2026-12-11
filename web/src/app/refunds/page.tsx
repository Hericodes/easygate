import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Refund policy · Look4Event" };

// Plain-language draft written to match how the site actually behaves. Have a lawyer review it before relying on it.
export default function RefundsPage() {
  return (
    <LegalPage title="Refund policy" updated="10 December 2026">
      <p>
        {SITE.name} sells tickets on behalf of event organizers. This page explains when you get your money back. Paid
        tickets are paid through Paystack, and refunds go back to the card or bank account you paid with.
      </p>

      <h2>You are refunded automatically when</h2>
      <ul>
        <li>
          <strong>The event is cancelled.</strong> Everyone who paid gets a full refund of the ticket price, and an email
          telling them so.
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

      <h2>Other refunds</h2>
      <p>
        If the date, time or venue changes, we email every ticket holder. If you can no longer go, ask for a refund through
        the <Link href="/help">Help page</Link> before the event starts. We decide these with the organizer, and we will
        usually agree when the change is significant.
      </p>
      <p>
        Tickets are not otherwise refundable because you changed your mind or couldn&apos;t attend. You can{" "}
        <strong>send your ticket to a friend</strong> instead, for free, from the ticket page.
      </p>
      <p>Tickets that have already been scanned at the gate are not normally refunded.</p>

      <h2>How long it takes</h2>
      <p>
        Once a refund is approved we send it to Paystack immediately. Your bank usually shows it within 10 working days.
        You can follow the status in <Link href="/tickets/history">Order history</Link>: it says <em>Refund on its way</em>{" "}
        until Paystack confirms it, then <em>Refunded</em>. A refunded ticket no longer works at the gate.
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
