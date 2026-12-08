"use client";

import { useState } from "react";
import { CheckIcon, ShareIcon } from "./icons";

/** Opens the phone's share sheet (WhatsApp, Instagram, …); copies the link where that isn't available. */
export default function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `${title} on Look4Event`, url });
      } catch {
        /* the user closed the share sheet */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="btn-ghost h-9 px-3.5 py-0"
    >
      {copied ? <CheckIcon className="h-4 w-4" /> : <ShareIcon className="h-4 w-4" />}
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
