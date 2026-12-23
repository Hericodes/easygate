"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Get verified" for organizers: asks an admin to check them now rather than at their first payout. */
export default function GetVerifiedButton({ requested, hasBankAccount }: { requested: boolean; hasBankAccount: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "sending" | "done">(requested ? "done" : "idle");
  const [error, setError] = useState("");

  if (state === "done") return <p className="font-semibold">Requested. We&apos;ll call or WhatsApp you soon.</p>;
  if (!hasBankAccount) {
    return (
      <Link href="/organizer/payouts#bank-account" className="btn-ghost h-9 shrink-0 bg-paper px-4 text-xs">
        Add your bank account to get verified
      </Link>
    );
  }

  async function ask() {
    setState("sending");
    setError("");
    const res = await fetch("/api/organizer/verification", { method: "POST" });
    if (res.ok) {
      setState("done");
      router.refresh();
    } else {
      setError((await res.json().catch(() => ({}))).error ?? "Couldn't send it. Try again.");
      setState("idle");
    }
  }

  return (
    <div className="shrink-0">
      <button type="button" onClick={ask} disabled={state === "sending"} className="btn-primary h-9 px-4 text-xs">
        {state === "sending" ? "Sending…" : "Get verified"}
      </button>
      {error && <p className="mt-1 text-xs font-semibold">{error}</p>}
    </div>
  );
}
