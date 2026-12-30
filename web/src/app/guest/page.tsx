import type { Metadata } from "next";
import GuestResendForm from "@/components/GuestResendForm";

export const metadata: Metadata = {
  title: "Get your guest link · Look4Event",
  description: "Registered for a private or code-only event? Get your guest link emailed to you again.",
  robots: { index: false, follow: false },
};

/** Where guests of private and code-only events get their guest link again. */
export default function GuestLinkPage() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <p className="eyebrow">Guests</p>
      <h1 className="mt-3 text-4xl font-medium">Get your guest link</h1>
      <p className="mt-3 text-muted">Registered for a private or code-only event? We&apos;ll email your guest link again.</p>
      <div className="mt-8">
        <GuestResendForm />
      </div>
    </div>
  );
}
