"use client";

import { useState } from "react";
import { SUPPORT_TOPICS } from "@/lib/support";

/** Help page contact form. Prefilled for signed-in users; an order reference helps us find a payment fast. */
export default function SupportForm({ name = "", email = "", reference = "" }: { name?: string; email?: string; reference?: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setState("sending");
    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
    });
    if (res.ok) return setState("sent");
    setError((await res.json()).error ?? "Couldn't send it. Try again.");
    setState("idle");
  }

  if (state === "sent") {
    return (
      <div role="status" className="rounded-xl bg-emerald-50 px-4 py-4 text-sm text-emerald-800">
        <p className="font-bold">Message sent.</p>
        <p className="mt-1">We&apos;ll reply by email, usually within a day. Check your spam folder too.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="s-name">Your name</label>
          <input id="s-name" name="name" required minLength={2} maxLength={80} defaultValue={name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="s-email">Email for our reply</label>
          <input id="s-email" name="email" type="email" required defaultValue={email} className="input" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="s-topic">What&apos;s it about?</label>
          <select id="s-topic" name="topic" required defaultValue={reference ? "PAYMENT" : "OTHER"} className="input">
            {SUPPORT_TOPICS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="s-ref">Order reference (if any)</label>
          <input id="s-ref" name="reference" maxLength={60} defaultValue={reference} placeholder="From your receipt, e.g. L4E_…" className="input font-mono" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="s-msg">Message</label>
        <textarea id="s-msg" name="message" required minLength={10} maxLength={3000} rows={5} className="input py-3" placeholder="What happened, and what you'd like us to do" />
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={state === "sending"} className="btn-primary">
        {state === "sending" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
