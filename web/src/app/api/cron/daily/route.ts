import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/lib/db";
import { expireStaleHolds } from "@/lib/tickets";
import { retryPendingRefunds } from "@/lib/event-manage";
import { reconcileHubRefunds } from "@/lib/payments";
import { layout, sendEmail } from "@/lib/email";
import { dateParts } from "@/lib/format";
import { deliverGuestEmails, queueReminders } from "@/lib/guest-emails";

export const maxDuration = 60;

/**
 * Daily housekeeping, run by Vercel Cron (vercel.json). Vercel sends `Authorization: Bearer <CRON_SECRET>`.
 * Seat holds also expire on their own whenever someone starts a checkout; this catches the rest.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const report: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      report[name] = await fn();
    } catch (err) {
      console.error(`Daily job: ${name} failed`, err);
      Sentry.captureException(err);
      report[name] = "failed";
    }
  };

  await step("expiredHolds", () => expireStaleHolds());
  await step("refunds", () => retryPendingRefunds(40));
  await step("hubRefunds", () => reconcileHubRefunds(50));
  await step("rateLimitRowsCleared", async () => (await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } })).count);
  await step("oldLinksCleared", async () =>
    (await prisma.authToken.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 7 * 864e5) } } })).count,
  );
  await step("ticketLookupsCleared", async () =>
    (await prisma.ticketLookup.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 864e5) } } })).count,
  );
  await step("reminders", sendTomorrowReminders);
  // Guests of private and code-only events. The guest-emails job does this every few minutes when a scheduler
  // calls it; this daily run is the safety net (it looks 36 hours ahead so no day-before reminder is missed).
  await step("guestReminders", () => queueReminders(new Date(), 36 * 3600e3));
  await step("guestEmails", () => deliverGuestEmails({ budgetMs: 20e3 }));
  return NextResponse.json(report);
}

/** "Your event is tomorrow" to everyone holding a ticket for an event starting tomorrow (Lagos time). */
async function sendTomorrowReminders() {
  // Lagos is UTC+1 all year (no daylight saving). Find the start of today in Lagos, as a UTC time.
  const lagosNow = new Date(Date.now() + 3600e3);
  const todayStart = Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate()) - 3600e3;
  const from = new Date(todayStart + 864e5);
  const to = new Date(todayStart + 2 * 864e5);

  const events = await prisma.event.findMany({
    where: { status: "APPROVED", cancelledAt: null, startsAt: { gte: from, lt: to } },
    select: { id: true, title: true, venue: true, startsAt: true },
  });
  let sent = 0;
  for (const event of events) {
    const holders = await prisma.ticket.findMany({
      where: { eventId: event.id, voidedAt: null, checkedInAt: null },
      distinct: ["userId"],
      select: { code: true, user: { select: { email: true, name: true } } },
    });
    const d = dateParts(event.startsAt);
    for (const h of holders) {
      const { html, text } = layout({
        heading: `${event.title} is tomorrow`,
        paragraphs: [
          `Hi ${h.user.name.split(" ")[0]}, see you tomorrow at ${d.time}.`,
          "Open your ticket now and save it to your phone, so the QR code works even without data at the gate.",
        ],
        details: [
          ["When", `${d.weekday}, ${d.day} ${d.month} at ${d.time}`],
          ["Where", event.venue],
        ],
        button: { label: "Open my ticket", href: `/tickets/${h.code}` },
      });
      if (await sendEmail({ to: h.user.email, subject: `Tomorrow: ${event.title}`, html, text })) sent++;
    }
  }
  return { events: events.length, sent };
}
