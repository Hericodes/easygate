import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

/** Public pages plus every live event (and the last 90 days of past ones) and every organizer with a live event. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const since = new Date(Date.now() - 90 * 24 * 3600e3);
  const events = await prisma.event.findMany({
    where: { status: "APPROVED", published: true, cancelledAt: null, access: { not: "PRIVATE" }, startsAt: { gte: since } },
    select: { slug: true, createdAt: true, editedAt: true, organizerId: true, startsAt: true, organizer: { select: { role: true } } },
    orderBy: { startsAt: "asc" },
    take: 5000,
  });
  const organizers = [...new Set(events.filter((e) => e.organizer.role !== "STUDENT").map((e) => e.organizerId))];
  const now = new Date();

  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/events`, changeFrequency: "hourly", priority: 0.9 },
    ...events.map((e) => ({
      url: `${base}/events/${e.slug}`,
      lastModified: e.editedAt ?? e.createdAt,
      changeFrequency: (e.startsAt > now ? "daily" : "monthly") as "daily" | "monthly",
      priority: e.startsAt > now ? 0.8 : 0.3,
    })),
    ...organizers.map((id) => ({ url: `${base}/organizers/${id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    { url: `${base}/organizers/apply`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/about`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/refunds`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/terms`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
