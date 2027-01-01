import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy policy · Look4Event" };

// Plain-language draft matching what the code collects. Have a lawyer check it against the Nigeria Data Protection Act 2023.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="1 January 2027">
      <p>
        This explains what personal information {SITE.legalName} collects through {SITE.name}, why, and what you can do
        about it. We follow the Nigeria Data Protection Act 2023.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email, password (stored only as a scrambled hash), and optionally your phone number, campus, profile photo and bio. If you sign in with Google, we receive your name, email and Google account ID.</li>
        <li><strong>Tickets and orders:</strong> what you bought, when, how much you paid, and when your ticket was scanned at the gate.</li>
        <li><strong>Payments:</strong> Avenz Lab, our payment partner, and its payment processor (Paystack or OPay) handle your card or bank details. We only receive the payment reference and result.</li>
        <li><strong>Organizers:</strong> application details, event information and pictures, and the bank account you add for payouts (we check the account name through our payment partner).</li>
        <li><strong>Things you do on the site:</strong> events you save, organizers you follow, messages you send to support.</li>
        <li><strong>Technical data:</strong> your IP address (to stop abuse such as repeated login attempts) and error reports when something breaks.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your account, sell you tickets and let you in at the gate (needed to provide the service).</li>
        <li>To send emails you need: receipts, ticket transfers, password resets, event changes and refunds.</li>
        <li>To tell you when an organizer you follow posts a new event (you choose to follow; you can unfollow any time).</li>
        <li>To prevent fraud, keep the site secure and fix problems (our legitimate interest).</li>
        <li>To keep financial records the law requires.</li>
      </ul>
      <p>We don&apos;t sell your information or use it for advertising.</p>

      <h2>Who sees it</h2>
      <ul>
        <li><strong>Organizers</strong> see the name and email of people who buy tickets to their events, for their guest list. Door staff see names while scanning.</li>
        <li><strong>Service providers</strong> who run parts of the site for us: Avenz Lab with Paystack or OPay (payments and payout account checks), Vercel (hosting and image storage), Neon (database), Resend (email), Sentry (error reports) and Google (if you use Google sign-in). Some of them store data outside Nigeria, with safeguards required by law.</li>
        <li><strong>Authorities</strong>, when the law requires it.</li>
      </ul>

      <h2>Cookies</h2>
      <p>
        We use a small number of cookies that the site needs: one keeps you logged in, one remembers your campus, one
        remembers which notifications you&apos;ve seen, and one remembers which shared link brought you to an event (for 7
        days, so the organizer can see which links work). We don&apos;t use advertising cookies.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Account details for as long as you have an account. Orders and payment records for up to 6 years, for tax and
        accounting. Support messages for 2 years. When you <Link href="/delete-account">delete your account</Link>, we remove your personal details and keep
        these records without your name or email.
      </p>

      <h2>Your rights</h2>
      <p>
        You can see and correct most of your details on your <Link href="/account">profile</Link>. You can <Link href="/delete-account">delete your
        account</Link> yourself. You can also ask us for a copy of your data or to stop using it, and you can complain to the Nigeria Data Protection
        Commission. Write to <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>; we answer within 30 days.
      </p>

      <h2>Security</h2>
      <p>
        Passwords are hashed, connections are encrypted, and one-time links in emails expire. No system is perfectly
        secure; if a breach affects you, we will tell you and the regulator as the law requires.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we&apos;ll tell you by email or on the site.</p>
    </LegalPage>
  );
}
