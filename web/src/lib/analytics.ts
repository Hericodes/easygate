import { prisma } from "./db";
import type { SalesDay } from "@/components/SalesChart";

const MAX_DAYS = 45;

/**
 * Tickets and the organizer's earnings (without the service fee) per day (Lagos calendar days) for an event's paid orders, with empty days
 * filled in, from the first sale to today (or the event's end), at most the last 45 days.
 */
export async function dailySales(eventId: string): Promise<SalesDay[]> {
  const rows = await prisma.$queryRaw<{ day: string; tickets: number; revenue: number }[]>`
    SELECT to_char(("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
           SUM("quantity")::int AS tickets,
           SUM("amountKobo" - "feeKobo")::int AS revenue
    FROM "Order"
    WHERE "eventId" = ${eventId} AND "status" = 'PAID' AND "paidAt" IS NOT NULL
    GROUP BY 1 ORDER BY 1`;
  if (!rows.length) return [];

  const byDay = new Map(rows.map((r) => [r.day, r]));
  const lagosToday = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  const last = rows[rows.length - 1].day > lagosToday ? rows[rows.length - 1].day : lagosToday;
  const start = new Date(`${rows[0].day}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);
  const from = new Date(Math.max(start.getTime(), end.getTime() - (MAX_DAYS - 1) * 864e5));

  const days: SalesDay[] = [];
  for (let t = from.getTime(); t <= end.getTime(); t += 864e5) {
    const d = new Date(t);
    const key = d.toISOString().slice(0, 10);
    const r = byDay.get(key);
    days.push({
      day: key,
      label: new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "UTC" }).format(d),
      tickets: r?.tickets ?? 0,
      revenueKobo: r?.revenue ?? 0,
    });
  }
  return days;
}
