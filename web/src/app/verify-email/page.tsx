import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { consumeToken } from "@/lib/auth-tokens";
import SimpleCard from "@/components/SimpleCard";
import { CircleCheckIcon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm email · Look4Event", robots: { index: false } };

/** Opened from the confirmation email. Confirms the address the link was sent to. */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const row = token ? await consumeToken(token, "VERIFY_EMAIL") : null;
  if (row) {
    await prisma.user.updateMany({
      where: { id: row.userId, email: row.email, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
  }

  if (!row) {
    return (
      <SimpleCard
        title="This link doesn't work"
        text="It may have expired, been used already, or be for an email you've since changed. Send a new one from your profile."
      >
        <Link href="/account#settings" className="btn-primary w-full py-3">
          Go to my profile
        </Link>
      </SimpleCard>
    );
  }
  return (
    <SimpleCard
      title="Email confirmed"
      text={
        <span className="flex items-center gap-2">
          <CircleCheckIcon className="h-4 w-4 text-accent" /> {row.email} is confirmed. You can now get free tickets and send tickets to friends.
        </span>
      }
    >
      <Link href="/events" className="btn-primary w-full py-3">
        Find events
      </Link>
    </SimpleCard>
  );
}
