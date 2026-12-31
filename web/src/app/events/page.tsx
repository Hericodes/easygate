import Link from "next/link";
import CampusPicker from "@/components/CampusPicker";
import CategoryNavigation from "@/components/CategoryNavigation";
import EmptyState from "@/components/EmptyState";
import EventGrid from "@/components/EventGrid";
import LoadMoreEvents from "@/components/LoadMoreEvents";
import SearchBar from "@/components/SearchBar";
import { SearchIcon } from "@/components/icons";
import { getCurrentUser } from "@/lib/auth";
import { campusInfo } from "@/lib/campus";
import { currentCampus } from "@/lib/campus-server";
import { cachedCountUpcoming, cachedUpcomingEvents } from "@/lib/events";
import { CATEGORIES } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q?.trim() || undefined;
  const category = CATEGORIES.some((c) => c.value === sp.category) ? sp.category : undefined;
  const campus = await currentCampus(await getCurrentUser());
  const filters = { q, category, campus };
  const [{ events, nextCursor }, total] = await Promise.all([cachedUpcomingEvents(filters), cachedCountUpcoming(filters)]);
  const catLabel = category ? CATEGORIES.find((c) => c.value === category)?.short : null;
  const filtered = Boolean(q || category);
  const place = campusInfo(campus).short;
  const here = `/events${q || category ? `?${new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}) })}` : ""}`;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">
            {q ? <>Results for “{q}”</> : catLabel ? catLabel : "Explore events"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {total === 1 ? "1 upcoming event" : `${total.toLocaleString()} upcoming events`}
            {catLabel && q ? ` in ${catLabel}` : ""} at {place}
          </p>
        </div>
        <CampusPicker current={campus} next={here} />
      </div>

      <SearchBar q={q} category={category} />
      <CategoryNavigation active={category ?? "ALL"} q={q} />

      <div>
        <EventGrid
          events={events}
          empty={
            <EmptyState
              icon={<SearchIcon className="h-7 w-7" />}
              title={filtered ? "No events match" : "No upcoming events yet"}
              text={
                filtered
                  ? "Try a different search or category."
                  : `New events at ${place} will show up here as soon as organizers publish them.`
              }
            >
              {filtered && (
                <Link href="/events" className="btn-ghost">
                  Show all events
                </Link>
              )}
            </EmptyState>
          }
        />
        <LoadMoreEvents initialCursor={nextCursor} query={{ q, category, campus }} offset={events.length} />
      </div>
    </div>
  );
}
