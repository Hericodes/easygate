"use client";

import { useState } from "react";
import { MailIcon } from "./icons";

/** "Confirm your email" with a resend button. */
export default function VerifyEmailNotice({ email, reason }: { email: string; reason?: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function resend() {
    setState("sending");
    const res = await fetch("/api/auth/verify-email", { method: "POST" });
    if (res.ok) {
      const body = await res.json();
      if (body.alreadyVerified) return window.location.reload();
      setState("sent");
    } else {
      setMessage((await res.json()).error ?? "Couldn't send it. Try again.");
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[#e7c98f] bg-[#f8ecd3] px-4 py-3 text-sm text-[#6b4a12] sm:flex-row sm:items-center">
      <MailIcon className="h-5 w-5 shrink-0" />
      <p className="flex-1">
        <span className="font-semibold">Confirm your email. </span>
        {reason ? `${reason} ` : ""}We sent a link to <span className="font-semibold">{email}</span>.
        {state === "sent" && <span className="block font-semibold">New link sent. Check your inbox (and spam).</span>}
        {state === "error" && <span className="block font-semibold">{message}</span>}
      </p>
      {state !== "sent" && (
        <button type="button" onClick={resend} disabled={state === "sending"} className="btn-ghost h-9 shrink-0 bg-paper px-4 text-xs">
          {state === "sending" ? "Sending…" : "Resend link"}
        </button>
      )}
    </div>
  );
}
