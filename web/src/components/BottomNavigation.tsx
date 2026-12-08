"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath } from "./NavLink";
import {
  CompassIcon,
  DashboardIcon,
  HomeIcon,
  QrIcon,
  ScanQrIcon,
  TicketIcon,
  UserIcon,
  type IconProps,
} from "./icons";

type Item = { href: string; label: string; Icon: (p: IconProps) => React.ReactElement; match: string[] };

/**
 * Phone tab bar. The middle tab is the quick action: for organizers it opens the ticket
 * scanner; for everyone else it shows their next ticket's QR code.
 * Hidden from the `sm` breakpoint up (the header has the links there).
 */
export default function BottomNavigation({ loggedIn, organizer }: { loggedIn: boolean; organizer: boolean }) {
  const pathname = usePathname();

  const left: Item[] = [
    { href: "/", label: "Home", Icon: HomeIcon, match: ["/"] },
    { href: "/tickets", label: "My Tickets", Icon: TicketIcon, match: ["/tickets"] },
  ];
  const right: Item[] = [
    organizer
      ? { href: "/organizer", label: "Dashboard", Icon: DashboardIcon, match: ["/organizer"] }
      : { href: "/events", label: "Explore", Icon: CompassIcon, match: ["/events"] },
    loggedIn
      ? { href: "/account", label: "Profile", Icon: UserIcon, match: ["/account", "/notifications"] }
      : { href: "/login", label: "Log in", Icon: UserIcon, match: ["/login", "/signup"] },
  ];
  const center = organizer
    ? { href: "/organizer/scan", label: "Scan tickets", short: "Scan", Icon: ScanQrIcon }
    : { href: loggedIn ? "/tickets/next" : "/login?next=/tickets", label: "Show my ticket", short: "My pass", Icon: QrIcon };

  const tab = (item: Item) => {
    const active = isActivePath(pathname, item.match);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
            active ? "text-ink" : "text-muted"
          }`}
        >
          <item.Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} />
          {item.label}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-page sm:hidden">
      <ul
        className="mx-auto grid max-w-lg grid-cols-5 px-1"
        style={{ height: "calc(3.75rem + env(safe-area-inset-bottom))", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {left.map(tab)}
        <li>
          <Link
            href={center.href}
            aria-label={center.label}
            className="flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-brand-600"
          >
            <span className="grid h-8 w-11 place-items-center rounded-lg bg-brand-600 text-white">
              <center.Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            {center.short}
          </Link>
        </li>
        {right.map(tab)}
      </ul>
    </nav>
  );
}
