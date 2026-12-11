"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Shown when a page crashes. The error is reported to Sentry (when it's set up). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-4 text-5xl font-medium sm:text-6xl">
        That didn&apos;t <em className="font-normal text-brand-600">load.</em>
      </h1>
      <p className="mt-4 text-muted">
        It&apos;s on our side, not yours. Try again; if it keeps happening, tell us on the Help page.
        {error.digest && (
          <span className="mt-2 block text-xs">
            Error code <span className="font-mono">{error.digest}</span>
          </span>
        )}
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <button type="button" onClick={reset} className="btn-primary">
          Try again
        </button>
        <Link href="/help" className="btn-ghost">
          Get help
        </Link>
      </div>
    </div>
  );
}
