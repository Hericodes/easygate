import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/ForgotPasswordForm";
import SimpleCard from "@/components/SimpleCard";

export const metadata: Metadata = { title: "Forgot password · Look4Event", robots: { index: false } };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <SimpleCard
      title="Forgot your password?"
      text="Enter the email you signed up with and we'll send you a link to choose a new one. This also works if you've only used Google so far."
    >
      <ForgotPasswordForm initialEmail={email ?? ""} />
    </SimpleCard>
  );
}
