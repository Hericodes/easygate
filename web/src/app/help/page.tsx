import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { SITE } from "@/lib/site";
import SupportForm from "@/components/SupportForm";
import { MailIcon } from "@/components/icons";

export const metadata: Metadata = {
  title: "Help · Look4Event",
  description: "Answers about payments, refunds, tickets and hosting events on Look4Event, and how to reach us.",
};

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "I paid but I don't see my ticket",
    a: (
      <>
        Open <Link href="/tickets/history">Order history</Link>. If the order says <em>Paying now</em>, tap <em>Check payment</em>{" "}
        and we check the payment again. If you were charged and it still has no ticket after 15 minutes, send us the order reference below
        and we&apos;ll sort it out or refund you.
      </>
    ),
  },
  {
    q: "How do refunds work?",
    a: (
      <>
        If an event is cancelled, everyone who paid is refunded automatically. Other refunds are up to the organizer and
        our team. Money goes back to the card or account you paid with, usually within 10 working days. See the{" "}
        <Link href="/refunds">refund policy</Link>.
      </>
    ),
  },
  {
    q: "Can I give my ticket to a friend?",
    a: (
      <>
        Yes. Open the ticket and choose <em>Send to a friend</em>, then enter the email they use on Look4Event. They get a
        new code and your old one stops working at the gate, so a screenshot of it won&apos;t get anyone in.
      </>
    ),
  },
  {
    q: "The gate says my ticket was already used",
    a: "Each ticket gets in once. If someone used a copy of your code, show the door staff your ticket page and contact the organizer. Never post your QR code online.",
  },
  {
    q: "I didn't get the confirmation email",
    a: (
      <>
        Check spam and promotions. On your <Link href="/account">profile</Link> you can send the link again. You can also
        always find your tickets under <Link href="/tickets">My tickets</Link>.
      </>
    ),
  },
  {
    q: "How do I delete my account?",
    a: (
      <>
        Open <Link href="/delete-account">Delete your account</Link>, or in the app open Profile, then <em>Delete my account</em>.
        The page says what we remove and what we have to keep.
      </>
    ),
  },
  {
    q: "How do I host an event and get paid?",
    a: (
      <>
        <Link href="/organizers/apply">Start hosting</Link>: anyone can create events. We check each event before it goes
        live until we&apos;ve verified you; verified organizers&apos; events go live at once. Free events cost ₦500 to
        submit. Add your bank account under Payouts in your dashboard; we verify who you are before your first payout.
      </>
    ),
  },
];

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const user = await getCurrentUser();
  const ref = (await searchParams).ref?.slice(0, 60) ?? "";
  const whatsapp = SITE.supportWhatsApp;

  return (
    <div className="mx-auto max-w-3xl space-y-10 py-4 sm:py-8">
      <header>
        <p className="eyebrow">Help</p>
        <h1 className="mt-3 text-4xl font-medium sm:text-5xl">How can we help?</h1>
        <p className="mt-3 text-muted">Most answers are below. If yours isn&apos;t, send us a message.</p>
      </header>

      <section aria-labelledby="faq">
        <h2 id="faq" className="sr-only">Common questions</h2>
        <div className="card divide-y divide-line overflow-hidden">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-bold text-ink marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {f.q}
                  <span aria-hidden className="text-xl leading-none text-muted transition group-open:rotate-45">+</span>
                </span>
              </summary>
              <div className="legal mt-1 text-sm">
                <p>{f.a}</p>
              </div>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="contact" className="card p-5 sm:p-7">
        <h2 id="contact" className="text-2xl font-medium">Send us a message</h2>
        <p className="mb-6 mt-1 text-sm text-muted">
          Or write to{" "}
          <a href={`mailto:${SITE.supportEmail}`} className="inline-flex items-center gap-1 font-semibold text-brand-600">
            <MailIcon className="h-4 w-4" /> {SITE.supportEmail}
          </a>
          {whatsapp && (
            <>
              {" "}or{" "}
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-600">
                WhatsApp us
              </a>
            </>
          )}
          .
        </p>
        <SupportForm name={user?.name} email={user?.email} reference={ref} />
      </section>
    </div>
  );
}
