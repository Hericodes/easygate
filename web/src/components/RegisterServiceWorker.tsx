"use client";

import { useEffect } from "react";

/** Registers /sw.js (offline door scanner) on the live site. Skipped in development, where it would cache stale builds. */
export default function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
