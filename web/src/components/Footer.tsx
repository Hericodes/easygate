import Link from "next/link";
import { Wordmark } from "./Logo";
import PartnerCredit from "./PartnerCredit";

export default function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-28 pt-16 text-sm text-muted sm:pb-12">
      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
          <Wordmark className="h-10" />
          <div className="space-y-1">
            <p>© {new Date().getFullYear()} · Made for OOU, Ago-Iwoye</p>
            <PartnerCredit />
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
          <Link href="/events" className="py-2 transition-colors hover:text-ink">Explore events</Link>
          <Link href="/tickets" className="py-2 transition-colors hover:text-ink">My tickets</Link>
          <Link href="/guest" className="py-2 transition-colors hover:text-ink">Find my guest page</Link>
          <Link href="/organizers/apply" className="py-2 transition-colors hover:text-ink">Host an event</Link>
          <Link href="/about" className="py-2 transition-colors hover:text-ink">About</Link>
          <Link href="/help" className="py-2 transition-colors hover:text-ink">Help</Link>
          <Link href="/refunds" className="py-2 transition-colors hover:text-ink">Refunds</Link>
          <Link href="/terms" className="py-2 transition-colors hover:text-ink">Terms</Link>
          <Link href="/privacy" className="py-2 transition-colors hover:text-ink">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
