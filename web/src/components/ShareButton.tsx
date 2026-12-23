"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, ShareIcon } from "./icons";

type Props = {
  title: string;
  /** The event's details, one per line; the link is added here. */
  caption: string;
  /** The flyer as a JPEG (our own address), or null when there's none to send. */
  flyerUrl: string | null;
  fileName: string;
};

/**
 * Opens the phone's share sheet. Where the phone can share pictures, it sends the flyer itself, with the
 * details and link as its caption, so WhatsApp shows it like any other flyer rather than as a small link
 * preview. Otherwise it shares the details and link, and where there's no share sheet it copies the link.
 */
export default function ShareButton({ title, caption, flyerUrl, fileName }: Props) {
  const [copied, setCopied] = useState(false);
  const flyer = useRef<Promise<File | null> | null>(null);

  function loadFlyer() {
    if (!flyerUrl) return Promise.resolve(null);
    flyer.current ??= fetch(flyerUrl)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => (blob && blob.type === "image/jpeg" ? new File([blob], fileName, { type: "image/jpeg" }) : null))
      .catch(() => null);
    return flyer.current;
  }

  // Fetched ahead (the browser only lets a page share for a moment after the tap), and only on phones
  // and computers that can share pictures at all.
  useEffect(() => {
    if (!flyerUrl || typeof navigator.canShare !== "function") return;
    const timer = window.setTimeout(loadFlyer, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadFlyer only reads the props listed
  }, [flyerUrl, fileName]);

  async function share() {
    const url = window.location.href;
    const text = `${caption}\n\nGet your ticket: ${url}`;
    if (navigator.share) {
      const file = typeof navigator.canShare === "function" ? await loadFlyer() : null;
      if (file && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return; // closed the share sheet
          // The app refused the picture: share the details and link instead.
        }
      }
      try {
        await navigator.share({ title, text });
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
    <button type="button" onClick={share} className="btn-ghost h-9 px-3.5 py-0">
      {copied ? <CheckIcon className="h-4 w-4" /> : <ShareIcon className="h-4 w-4" />}
      {copied ? "Link copied" : "Share"}
    </button>
  );
}
