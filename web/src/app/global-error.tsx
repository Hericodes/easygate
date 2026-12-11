"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Last-resort error screen, used when the root layout itself fails. It replaces the whole page, so it brings its own styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f5efe6", color: "#1f1a14", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <p style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: "#6e6558" }}>Look4Event</p>
          <h1 style={{ fontSize: 36, fontWeight: 500, margin: "12px 0" }}>Something went wrong</h1>
          <p style={{ color: "#6e6558" }}>
            Please try again in a moment.
            {error.digest && <span style={{ display: "block", fontSize: 12, marginTop: 8 }}>Error code {error.digest}</span>}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 20, padding: "12px 20px", borderRadius: 12, border: 0, background: "#6415f5", color: "#fff", fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
