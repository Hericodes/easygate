import type { Metadata } from "next";
import Link from "next/link";
import GuestResendForm from "@/components/GuestResendForm";

export const metadata: Metadata = {
  title: "Find my events · Look4Event",
  description: "Registered for a private or code-only event? Type your email and we'll send you the links to all your events.",
  robots: { index: false, follow: false },
};

/** Where guests of private and code-only events get their guest link again. */
export default function GuestLinkPage() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <p className="eyebrow">Guests</p>
      <h1 className="mt-3 text-4xl font-medium">Find my events</h1>
      <p className="mt-3 text-muted">
        Registered for a private or code-only event? Type the email you registered with and we&apos;ll email you the links to all your
        upcoming events. No account needed.
      </p>
      <div className="mt-8">
        <GuestResendForm />
      </div>
      <p className="mt-6 text-sm text-muted">
        Have a Look4Event account with the same email? Your events are also in{" "}
        <Link href="/login?next=/tickets" className="font-semibold text-brand-700 underline">My Tickets</Link>.
      </p>
    </div>
  );
}
