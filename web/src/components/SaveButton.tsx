"use client";

import { useState } from "react";
import { HeartIcon } from "./icons";

/** Heart button to save an event to your list (/saved). Sends visitors who aren't signed in to log in. */
export default function SaveButton({ slug, initial, loggedIn }: { slug: string; initial: boolean; loggedIn: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!loggedIn) {
      window.location.href = `/login?next=${encodeURIComponent(`/events/${slug}`)}`;
      return;
    }
    setBusy(true);
    const next = !saved;
    setSaved(next); // feels instant; undone below if the server says no
    const res = await fetch(`/api/events/${slug}/save`, { method: next ? "POST" : "DELETE" });
    if (!res.ok) setSaved(!next);
    setBusy(false);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? "Remove from saved events" : "Save event"}
      title={saved ? "Saved" : "Save for later"}
      className={`grid h-10 w-10 place-items-center rounded-full ring-1 transition active:scale-95 ${
        saved ? "bg-hot/10 text-hot ring-hot/30" : "text-ink ring-line hover:bg-sand"
      }`}
    >
      <HeartIcon className="h-5 w-5" filled={saved} />
    </button>
  );
}
