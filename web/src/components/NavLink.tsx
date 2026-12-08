"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function isActivePath(pathname: string, prefixes: string[]) {
  return prefixes.some((p) =>
    p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/"),
  );
}

/** Header link; the active one is ink with a thin underline. */
export default function NavLink({
  href,
  match,
  children,
}: {
  href: string;
  match?: string[];
  children: React.ReactNode;
}) {
  const active = isActivePath(usePathname(), match ?? [href]);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group relative px-3 py-2 text-sm font-medium transition-colors ${
        active ? "text-ink" : "text-muted hover:text-ink"
      }`}
    >
      {children}
      <span
        aria-hidden
        className={`absolute inset-x-3 -bottom-[13px] h-0.5 origin-left bg-ink transition-transform duration-300 ${
          active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
        }`}
      />
    </Link>
  );
}
