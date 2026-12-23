import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer, isVerifiedOrganizer, needsEmailVerification } from "@/lib/auth";
import { naira } from "@/lib/format";
import { FREE_EVENT_FEE_KOBO } from "@/lib/pricing";
import ApplyForm from "@/components/ApplyForm";
import VerifyEmailNotice from "@/components/VerifyEmailNotice";
import PartnerCredit from "@/components/PartnerCredit";
import { CheckIcon, CreditCardIcon, ScanIcon, ShieldCheckIcon, TrendingUpIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const PERKS = [
  { Icon: CreditCardIcon, title: "Sell tickets online", text: "Students pay online at a secure checkout run by Avenz Lab, our payment partner." },
  { Icon: ShieldCheckIcon, title: "No fake tickets", text: "Every ticket has a unique QR code that works only once." },
  { Icon: ScanIcon, title: "Scan at the gate", text: "Check guests in with your phone camera." },
  { Icon: TrendingUpIcon, title: "Track sales live", text: "See tickets sold, revenue and attendance in your dashboard." },
];

export default async function ApplyPage() {
  const user = await getCurrentUser();
  const organizer = isOrganizer(user);
  const verified = isVerifiedOrganizer(user);
  const eventCount = user && organizer ? await prisma.event.count({ where: { organizerId: user.id } }) : 0;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_440px]">
      <section>
        <div className="animate-fade-up">
          <p className="eyebrow">For OOU clubs, associations &amp; promoters</p>
          <h1 className="mt-3 max-w-lg text-4xl font-medium leading-[1.05] sm:text-5xl">
            Host your event on <em className="font-normal text-brand-600">Look4Event.</em>
          </h1>
          <p className="mt-4 max-w-lg text-muted">
            Anyone can host on Look4Event. Tell us who you are and create your first event straight away. Our team checks
            each event before it goes live, until we&apos;ve verified you; verified organizers publish instantly and get a
            Verified badge. We verify you before your first payout.
          </p>
          <p className="mt-2 max-w-lg text-sm text-muted">Free events cost {naira(FREE_EVENT_FEE_KOBO)} to submit.</p>
        </div>
        <ul className="mt-8 grid gap-x-8 gap-y-6 border-t border-line pt-8 sm:grid-cols-2">
          {PERKS.map(({ Icon, title, text }, i) => (
            <li
              key={title}
              className="animate-fade-up"
              style={{ animationDelay: `${180 + i * 70}ms` }}
            >
              <Icon className="h-5 w-5 text-brand-600" />
              <p className="mt-3 font-semibold text-ink">{title}</p>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </li>
          ))}
        </ul>
        <PartnerCredit lead="Built in partnership with" end="." className="mt-8 border-t border-line pt-5" />
      </section>

      <aside className="card animate-fade-up self-start p-6" style={{ animationDelay: "150ms" }}>
        {!user ? (
          <div className="space-y-3 text-center">
            <h2 className="text-lg font-bold">First, create a free account</h2>
            <p className="text-sm text-muted">You&apos;ll host with your Look4Event account.</p>
            <Link href="/signup?next=/organizers/apply" className="btn-primary w-full">Sign up</Link>
            <Link href="/login?next=/organizers/apply" className="btn-ghost w-full">I have an account</Link>
          </div>
        ) : organizer ? (
          <div className="space-y-3 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent text-white">
              <CheckIcon className="h-7 w-7" />
            </span>
            <h2 className="text-lg font-bold">{verified ? "You're a verified organizer" : "You can host events"}</h2>
            <p className="text-sm text-muted">
              {verified
                ? "Your events go live as soon as you publish them."
                : "Our team checks each of your events before it goes live. We'll verify you before your first payout."}
            </p>
            <Link href={eventCount ? "/organizer" : "/organizer/events/new"} className="btn-primary w-full">
              {eventCount ? "Go to dashboard" : "Create your first event"}
            </Link>
          </div>
        ) : needsEmailVerification(user) ? (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">Start hosting</h2>
            <VerifyEmailNotice email={user.email} reason="You need a confirmed email to host events." />
          </div>
        ) : (
          <>
            <h2 className="text-lg font-bold">Start hosting</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Takes a minute. You can create your event right after.</p>
            <ApplyForm />
          </>
        )}
      </aside>
    </div>
  );
}
