import type { Metadata } from "next";
import Link from "next/link";
import { peekToken } from "@/lib/auth-tokens";
import ResetPasswordForm from "@/components/ResetPasswordForm";
import SimpleCard from "@/components/SimpleCard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reset password · Look4Event", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = token ? await peekToken(token, "RESET_PASSWORD") : null;

  if (!token || !valid) {
    return (
      <SimpleCard title="This link doesn't work" text="Reset links work for 1 hour and only once. Ask for a new one below.">
        <Link href="/forgot-password" className="btn-primary w-full py-3">
          Send a new link
        </Link>
      </SimpleCard>
    );
  }
  return (
    <SimpleCard
      title="Choose a new password"
      text={
        <>
          For <span className="font-semibold text-ink">{valid.email}</span>. Use at least 8 characters. You&apos;ll be signed out on
          other devices.
        </>
      }
    >
      <ResetPasswordForm token={token} />
    </SimpleCard>
  );
}
