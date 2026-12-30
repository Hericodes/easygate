import Link from "next/link";

/**
 * What every wrong, cancelled or switched-off invite link and every removed guest's link shows. The same for all
 * of them, and nothing about the event, so a link can't be used to find out what it was for.
 */
export default function GuestNotAvailable() {
  return (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="eyebrow">Look4Event</p>
      <h1 className="mt-4 text-4xl font-medium sm:text-5xl">This event is not available</h1>
      <p className="mt-4 text-muted">
        The link may be wrong, or it may have been cancelled or replaced. If you think it should work, ask the organizer for a new one.
      </p>
      <p className="mt-8 text-sm text-muted">
        Registered already?{" "}
        <Link href="/guest" className="font-semibold text-brand-600 underline">
          Get your guest link again
        </Link>
      </p>
    </div>
  );
}
