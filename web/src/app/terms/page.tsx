import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of use · Look4Event" };

// Plain-language draft. Have a lawyer review it, and fill in LEGAL_NAME, before relying on it.
export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="22 December 2026">
      <p>
        These terms apply when you use {SITE.name} (the website and app), run by {SITE.legalName} (&ldquo;we&rdquo;). By
        creating an account or buying a ticket you agree to them.
      </p>

      <h2>1. What we do</h2>
      <p>
        {SITE.name} lets students find events and buy tickets, and lets organizers sell tickets and check guests
        in. The organizer, not {SITE.name}, runs each event and is responsible for it: the programme, the venue, safety
        and anything promised in the event description.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>Give your real name and an email address you can read. One account per person.</li>
        <li>Keep your password private. You are responsible for what happens on your account.</li>
        <li>We may suspend accounts used for fraud, ticket touting, abuse or anything illegal.</li>
      </ul>

      <h2>3. Tickets</h2>
      <ul>
        <li>A ticket is a right to enter one event, once. The QR code is the ticket: anyone holding a copy can use it first, so don&apos;t share it.</li>
        <li>When you start checkout we hold your tickets for 15 minutes. If you don&apos;t finish paying in that time, they are released.</li>
        <li>Organizers may limit how many tickets one account can buy.</li>
        <li>You may send a ticket to someone else for free through the site. Reselling tickets for more than you paid is not allowed, and resold tickets may be cancelled.</li>
        <li>The organizer and venue may refuse entry for safety reasons or if you break their rules. Bring a student ID if the event asks for one.</li>
      </ul>

      <h2>4. Payments and refunds</h2>
      <p>
        Payments are taken by Avenz Lab, our payment partner, through a licensed payment processor (Paystack or OPay); we don&apos;t see or store your card details. Prices are in naira and include
        any fees shown at checkout. Refunds follow our <Link href="/refunds">refund policy</Link>.
      </p>

      <h2>5. Organizers</h2>
      <ul>
        <li>
          Anyone may host. We review each event before it is published, except events by organizers we have verified, and
          may decline or remove any event at any time. Free events carry a ₦500 submission fee.
        </li>
        <li>We verify who you are (for example by phone and your bank account name) before paying you out.</li>
        <li>Event details must be accurate. If you change the date, time or venue, ticket holders are told and may be refunded.</li>
        <li>If you cancel an event, every paid ticket is refunded. Money already paid out to you for refunded tickets may be deducted from future payouts or requested back.</li>
        <li>
          {SITE.name} may keep a service fee from each paid ticket, shown on your payouts page. The rest is paid by bank transfer
          to the account you add, when you request a payout from your payouts page.
        </li>
        <li>You are responsible for your event complying with the law and with university rules, and for any permits.</li>
      </ul>

      <h2>6. Things you must not do</h2>
      <ul>
        <li>Post false, offensive or illegal events or content, or use someone else&apos;s pictures without permission.</li>
        <li>Copy, forge or tamper with tickets, or try to get around ticket limits.</li>
        <li>Try to break, overload or gain unauthorised access to the site.</li>
      </ul>

      <h2>7. Liability</h2>
      <p>
        We work hard to keep the site running, but we provide it as it is and can&apos;t promise it will always be
        available. We are not responsible for how an event is run, or for loss or injury at an event. Nothing in these
        terms limits rights you have under Nigerian consumer protection law.
      </p>

      <h2>8. Changes</h2>
      <p>
        We may update these terms. If the change is important we will tell you by email or on the site. The date at the top
        shows the latest version.
      </p>

      <h2>9. Contact</h2>
      <p>
        <Link href="/help">Help page</Link> or <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. These terms
        are governed by the laws of the Federal Republic of Nigeria.
      </p>
    </LegalPage>
  );
}
