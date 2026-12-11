import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { scanAccess } from "@/lib/staff";
import Scanner from "@/components/Scanner";

export const dynamic = "force-dynamic";

/** The door scanner. Open to the organizer, admins and the event's door staff. Works offline once the guest list is downloaded. */
export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/organizer/events/${id}/scan`)}`);
  const access = await scanAccess(user, id);
  if (!access) notFound();
  const event = await prisma.event.findUniqueOrThrow({ where: { id }, select: { title: true, cancelledAt: true } });

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <Link
          href={access === "owner" ? `/organizer/events/${id}` : "/organizer/scan"}
          className="inline-block py-2 text-sm font-medium text-muted transition-colors hover:text-brand-700"
        >
          ← {access === "owner" ? event.title : "My door duty"}
        </Link>
        <h1 className="font-display text-3xl font-bold tracking-tight">Check-in scanner</h1>
        <p className="text-sm text-muted">
          {access === "staff" ? `You're on the door for ${event.title}. ` : ""}Point the camera at a guest&apos;s QR code, or type the code.
        </p>
      </div>
      {event.cancelledAt ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">This event was cancelled. Its tickets no longer work.</p>
      ) : (
        <Scanner eventId={id} />
      )}
    </div>
  );
}
