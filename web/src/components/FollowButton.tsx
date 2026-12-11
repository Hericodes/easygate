"use client";

import { useState } from "react";
import { CheckIcon, UserPlusIcon } from "./icons";

/** Follow an organizer to get an email when they publish a new event. */
export default function FollowButton({
  organizerId,
  initial,
  loggedIn,
  followers,
  compact = false,
}: {
  organizerId: string;
  initial: boolean;
  loggedIn: boolean;
  followers: number;
  compact?: boolean;
}) {
  const [following, setFollowing] = useState(initial);
  const [count, setCount] = useState(followers);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!loggedIn) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    setBusy(true);
    const res = await fetch(`/api/organizers/${organizerId}/follow`, { method: following ? "DELETE" : "POST" });
    if (res.ok) {
      const body = await res.json();
      setFollowing(body.following);
      setCount(body.followers);
    }
    setBusy(false);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={following}
      className={`${following ? "btn-soft" : "btn-ghost"} ${compact ? "h-8 rounded-lg px-3 text-xs" : "h-10 px-4"}`}
    >
      {following ? <CheckIcon className="h-4 w-4" strokeWidth={2.6} /> : <UserPlusIcon className="h-4 w-4" />}
      {following ? "Following" : "Follow"}
      {!compact && count > 0 && <span className="text-muted">· {count.toLocaleString()}</span>}
    </button>
  );
}
