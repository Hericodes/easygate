"use client";

import { useState } from "react";
import EventCard, { type EventCardData } from "./EventCard";

type Card = EventCardData & { id: string };

/** "Show more events": fetches the next page from /api/events and adds it under the grid. */
export default function LoadMoreEvents({
  initialCursor,
  query,
  offset,
}: {
  initialCursor: string | null;
  /** The same filters as the page: q, category, campus. */
  query: Record<string, string | undefined>;
  /** How many cards are already showing (for the entrance animation stagger). */
  offset: number;
}) {
  const [cursor, setCursor] = useState(initialCursor);
  const [events, setEvents] = useState<Card[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!cursor && !events.length) return null;

  async function more() {
    if (!cursor) return;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ cursor });
    for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
    try {
      const res = await fetch(`/api/events?${params}`);
      if (!res.ok) throw new Error();
      const body: { events: Card[]; nextCursor: string | null } = await res.json();
      setEvents((list) => [...list, ...body.events]);
      setCursor(body.nextCursor);
    } catch {
      setError("Couldn't load more events. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {events.length > 0 && (
        <div className="mt-9 grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {events.map((e, i) => (
            <EventCard key={e.id} event={e} index={i % 8} />
          ))}
        </div>
      )}
      {cursor && (
        <div className="mt-10 flex flex-col items-center gap-2">
          <button onClick={more} disabled={loading} className="btn-ghost px-6">
            {loading ? "Loading…" : "Show more events"}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <span className="sr-only">{offset + events.length} events shown</span>
        </div>
      )}
    </>
  );
}
