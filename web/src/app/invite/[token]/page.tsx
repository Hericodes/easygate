import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { inviteByToken, normalizeEmail } from "@/lib/guests";
import { guestRegistration } from "@/lib/guest-orders";
import { prisma } from "@/lib/db";
import { guestPagePath } from "@/lib/guest-tokens";
import GuestEventSummary, { GuestStateCard } from "@/components/GuestEventSummary";
import GuestRegisterForm from "@/components/GuestRegisterForm";
import { LockIcon } from "@/components/icons";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Private links stay out of search engines, and the token never leaks to other sites through the Referer header. */
export const metadata: Metadata = {
  title: "You're invited · Look4Event",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const STATE = {
  cancelled: ["This event has been cancelled", "The organizer called it off."],
  ended: ["This event has ended", "Registration is closed."],
  closed: ["Registration has closed", "The organizer isn't taking new guests any more."],
  full: ["Registration is full", "Every place has been taken. Ask the organizer if more open up."],
} as const;

/**
 * A private event's invite link. Opening it doesn't use it up (chat apps open links to build previews); only
 * registering does. Anything wrong with the link shows "This event is not available" and nothing else.
 */
export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ payment?: string }>;
}) {
  const { token } = await params;
  const { payment } = await searchParams;
  const [invite, user] = await Promise.all([inviteByToken(token), getCurrentUser()]);
  if (!invite) notFound();
  const event = invite.event;
  const { state, ticketTypes } = await guestRegistration(event, user);
  const used = invite.kind === "PERSONAL" && invite.status === "USED";
  // Logged in as the account that registered, or with its verified email: straight to their guest page.
  const mine =
    used && user
      ? await prisma.registration.findFirst({
          where: {
            inviteId: invite.id,
            status: "CONFIRMED",
            OR: [{ userId: user.id }, ...(user.emailVerifiedAt ? [{ email: normalizeEmail(user.email) }] : [])],
          },
          select: { id: true },
        })
      : null;

  return (
    <GuestEventSummary
      event={event}
      badge={
        <p className="eyebrow inline-flex items-center gap-1.5">
          <LockIcon className="h-3.5 w-3.5" /> Private event · invite only
        </p>
      }
    >
      {mine ? (
        <GuestStateCard title="You're registered" text="Everything for this event is on your guest page.">
          <Link href={guestPagePath(mine.id)} className="btn-primary mt-4">Open my guest page</Link>
        </GuestStateCard>
      ) : used ? (
        <GuestStateCard title="You've registered with this link" text="Your guest link is in your email. Lost it? We can send it again.">
          <Link href="/guest" className="btn-ghost mt-4">Send my guest link</Link>
        </GuestStateCard>
      ) : state !== "open" ? (
        <GuestStateCard title={STATE[state][0]} text={STATE[state][1]} />
      ) : (
        <GuestRegisterForm
          mode={{ kind: "invite", token }}
          organizerName={event.organizer.name}
          defaultEmail={invite.email ?? ""}
          account={user ? { name: user.name, email: user.email, verified: Boolean(user.emailVerifiedAt) } : null}
          needsAccount={event.guestsNeedAccount}
          returnTo={`/invite/${token}`}
          ticketTypes={ticketTypes}
          paymentFailed={payment === "failed"}
        />
      )}
    </GuestEventSummary>
  );
}
