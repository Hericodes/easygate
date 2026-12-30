import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { deliverGuestEmails, queueReminders } from "@/lib/guest-emails";

export const maxDuration = 60;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  return Boolean(secret) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/**
 * Guest emails for private and code-only events: queues the day-before and hour-before reminders that are due,
 * then sends everything waiting (including failed emails being tried again).
 * Meant to run every 10 to 15 minutes from a scheduler, with `Authorization: Bearer <CRON_SECRET>`.
 * Safe to run more often, or twice at once: no guest gets the same email twice.
 */
async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const queued = await queueReminders();
    const delivered = await deliverGuestEmails({ budgetMs: 45e3 });
    return NextResponse.json({ queued, ...delivered });
  } catch (err) {
    console.error("Guest emails job failed", err);
    Sentry.captureException(err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
