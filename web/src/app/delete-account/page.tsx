import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { deletionCheck } from "@/lib/delete-account";
import { SITE } from "@/lib/site";
import DeleteAccountForm from "@/components/DeleteAccountForm";

export const metadata: Metadata = {
  title: "Delete your account · Look4Event",
  description: "How to delete your Look4Event account, what we remove and what we keep.",
};
export const dynamic = "force-dynamic";

/** Open to everyone: the app stores link here, so it also explains how to do it without being logged in. */
export default async function DeleteAccountPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const user = await getCurrentUser();
  if (!user && (await searchParams).done) {
    return (
      <div className="mx-auto max-w-2xl py-4 sm:py-8">
        <h1 className="text-4xl font-medium sm:text-5xl">Your account is deleted</h1>
        <p className="mt-4 text-muted">We&apos;ve removed your details and logged you out everywhere. You can sign up again any time.</p>
        <Link href="/events" className="btn-primary mt-6">See events</Link>
      </div>
    );
  }
  const check = user ? await deletionCheck(user.id) : null;
  return (
    <div className="mx-auto max-w-2xl py-4 sm:py-8">
      <h1 className="text-4xl font-medium sm:text-5xl">Delete your account</h1>
      <div className="legal mt-6">
        <p>This deletes your {SITE.name} account for good. It can&apos;t be undone.</p>
        <h2>What we remove</h2>
        <ul>
          <li>Your name, email, phone number, photo and bio.</li>
          <li>Your password, Google sign-in, bank account and withdrawal PIN.</li>
          <li>Events you saved, organizers you follow and your own followers.</li>
        </ul>
        <h2>What we keep</h2>
        <ul>
          <li>Orders, tickets and payouts, without your name or email, for up to 6 years for tax and accounting.</li>
          <li>Pages of past events you hosted, shown as hosted by a deleted account.</li>
          <li>Messages you sent to support, without your name or email, for 2 years.</li>
        </ul>
        <p>Our payment partners keep their own payment records, as the law requires of them.</p>
      </div>
      <section className="card mt-8 p-5 sm:p-7">
        {check ? (
          <DeleteAccountForm check={check} />
        ) : (
          <>
            <h2 className="text-2xl font-medium">Log in to delete it</h2>
            <p className="mt-2 text-sm text-muted">
              Log in here, or in the app open Profile, then Delete my account. Can&apos;t log in? Write to{" "}
              <a href={`mailto:${SITE.supportEmail}`} className="font-semibold text-brand-600">{SITE.supportEmail}</a> from the account&apos;s email address.
            </p>
            <Link href="/login?next=/delete-account" className="btn-primary mt-5">Log in</Link>
          </>
        )}
      </section>
    </div>
  );
}
