import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import ApplyForm from "@/components/ApplyForm";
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
  const application = user
    ? await prisma.organizerApplication.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
      })
    : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_440px]">
      <section>
        <div className="animate-fade-up">
          <p className="eyebrow">For OOU clubs, associations &amp; promoters</p>
          <h1 className="mt-3 max-w-lg text-4xl font-medium leading-[1.05] sm:text-5xl">
            Host your event on <em className="font-normal text-brand-600">Look4Event.</em>
          </h1>
          <p className="mt-4 max-w-lg text-muted">
            To keep events on Look4Event genuine, organizers are verified before they can sell tickets. Apply here and
            we&apos;ll review your application, usually within 48 hours.
          </p>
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
            <p className="text-sm text-muted">You&apos;ll apply with your Look4Event account.</p>
            <Link href="/signup?next=/organizers/apply" className="btn-primary w-full">Sign up</Link>
            <Link href="/login?next=/organizers/apply" className="btn-ghost w-full">I have an account</Link>
          </div>
        ) : isOrganizer(user) ? (
          <div className="space-y-3 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent text-white">
              <CheckIcon className="h-7 w-7" />
            </span>
            <h2 className="text-lg font-bold">You&apos;re an approved organizer</h2>
            <Link href="/organizer" className="btn-primary w-full">Go to dashboard</Link>
          </div>
        ) : application?.status === "PENDING" ? (
          <div className="space-y-2 text-center">
            <h2 className="text-lg font-bold">Application under review</h2>
            <p className="text-sm text-muted">
              We received your application for <strong>{application.orgName}</strong>. We&apos;ll
              contact you on {application.phone}. Once approved, the organizer dashboard appears
              in your menu.
            </p>
          </div>
        ) : (
          <>
            {application?.status === "REJECTED" && (
              <div className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Your last application wasn&apos;t approved
                {application.reviewNote ? `: ${application.reviewNote}` : "."} You can apply again.
              </div>
            )}
            <h2 className="mb-4 text-lg font-bold">Organizer application</h2>
            <ApplyForm />
          </>
        )}
      </aside>
    </div>
  );
}
