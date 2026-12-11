import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";
import { googleEnabled } from "@/lib/google";
import { CAMPUSES } from "@/lib/campus";

export const dynamic = "force-dynamic";

export default function SignupPage() {
  return (
    <Suspense>
      <AuthForm mode="signup" googleEnabled={googleEnabled()} campuses={CAMPUSES.map((c) => ({ code: c.code, name: c.name }))} />
    </Suspense>
  );
}
