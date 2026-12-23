import Link from "next/link";
import { isAdmin, publishesWithoutReview } from "@/lib/auth";
import { requireOrganizer } from "@/lib/organizer";
import EventForm from "@/components/EventForm";
import { CAMPUSES, DEFAULT_CAMPUS, isCampus } from "@/lib/campus";
import { ChevronLeftIcon, ShieldCheckIcon } from "@/components/icons";

export default async function NewEventPage() {
  const user = await requireOrganizer();
  // Admins' and verified organizers' events go live at once; admins also skip the free-event fee.
  const autoApprove = publishesWithoutReview(user);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href="/organizer" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-muted transition-colors hover:text-brand-600">
          <ChevronLeftIcon className="h-4 w-4" strokeWidth={2.4} /> Dashboard
        </Link>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Create an event</h1>
      </div>
      <p className="flex items-start gap-3 rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-900">
        <ShieldCheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        {autoApprove ? (
          <>You&apos;re verified: your event goes live as soon as you publish it.</>
        ) : (
          <>
            A Look4Event admin checks your event before students can see it, usually within 24 hours. You&apos;ll get a
            notification when it&apos;s live. Once we&apos;ve verified you, your events go live straight away.
          </>
        )}
      </p>
      <EventForm
        autoApprove={autoApprove}
        noFee={isAdmin(user)}
        campuses={CAMPUSES.map((c) => ({ code: c.code, name: c.name }))}
        defaultCampus={isCampus(user.campus) ? user.campus : DEFAULT_CAMPUS}
      />
    </div>
  );
}
