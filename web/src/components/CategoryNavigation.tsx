import Link from "next/link";
import { CATEGORIES } from "@/lib/format";

/**
 * Category filter for the Explore page (All, Parties, Concerts, …) as plain text tabs.
 * `active` highlights one.
 */
export default function CategoryNavigation({ active, q }: { active?: string; q?: string }) {
  const href = (category?: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (category) p.set("category", category);
    const qs = p.toString();
    return `/events${qs ? `?${qs}` : ""}`;
  };

  const items = [
    { value: "ALL", label: "All events", href: href() },
    ...CATEGORIES.map((c) => ({ value: c.value as string, label: c.short as string, href: href(c.value) })),
  ];

  return (
    <nav aria-label="Event categories" className="border-b border-line">
      <ul className="no-scrollbar -mb-px flex gap-6 overflow-x-auto">
        {items.map((item) => {
          const isActive = (active ?? "ALL") === item.value;
          return (
            <li key={item.value} className="shrink-0">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`block border-b-2 py-3 text-sm font-medium transition-colors ${
                  isActive ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
