import Link from "next/link";
import { Wordmark } from "./Logo";

export default function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pb-28 pt-16 text-sm text-muted sm:pb-12">
      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-baseline gap-3">
          <Wordmark className="text-lg" />
          <p>© {new Date().getFullYear()} · Made for OOU, Ago-Iwoye</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
          <Link href="/events" className="py-2 transition-colors hover:text-ink">Explore events</Link>
          <Link href="/tickets" className="py-2 transition-colors hover:text-ink">My tickets</Link>
          <Link href="/organizers/apply" className="py-2 transition-colors hover:text-ink">Become an organizer</Link>
          <Link href="/help" className="py-2 transition-colors hover:text-ink">Help</Link>
          <Link href="/refunds" className="py-2 transition-colors hover:text-ink">Refunds</Link>
          <Link href="/terms" className="py-2 transition-colors hover:text-ink">Terms</Link>
          <Link href="/privacy" className="py-2 transition-colors hover:text-ink">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
