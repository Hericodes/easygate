"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** An admin verifies an organizer (after checking who they are) or removes it. */
export default function VerifyOrganizerButton({
  userId,
  name,
  verified,
  checklist,
}: {
  userId: string;
  name: string;
  verified: boolean;
  checklist: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function toggle() {
    const question = verified
      ? `Remove ${name}'s verification? Their new events will wait for review again, and they can't be paid until verified again.`
      : `Verify ${name}?\n\n${checklist}\n\nTheir events will go live without review, and they can be paid out.`;
    if (!window.confirm(question)) return;
    setLoading(true);
    const res = await fetch(`/api/admin/organizers/${userId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verified: !verified }),
    });
    setLoading(false);
    if (!res.ok) window.alert((await res.json()).error);
    router.refresh();
  }

  return (
    <button type="button" disabled={loading} onClick={toggle} className={verified ? "btn-ghost h-9 px-3 text-xs" : "btn-primary h-9 px-3 text-xs"}>
      {loading ? "Saving…" : verified ? "Remove verification" : "Verify organizer"}
    </button>
  );
}
