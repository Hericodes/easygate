import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { layout, sendEmails, type Email } from "./email";
import { dateParts, hasEnded, money } from "./format";
import { guestPagePath } from "./guest-tokens";
import { normalizeEmail, ONLINE_VENUE } from "./guests";
import { isReleased } from "./materials";

/**
 * Emails to guests of private and code-only events. Each one is written to the GuestEmail log first, then sent;
 * a failed one is tried again a few times (2, 15 and 60 minutes later), and the organizer sees any that never
 * went out. Nothing secret is stored: each email is built again from the registration whenever it's sent.
 */

export const GUEST_EMAIL_KINDS = ["CONFIRMATION", "REMINDER_DAY", "REMINDER_HOUR", "MATERIALS", "CHANGED", "CANCELLED"] as const;
export type GuestEmailKind = (typeof GUEST_EMAIL_KINDS)[number];

/** What the organizer sees for each kind of email. */
export const GUEST_EMAIL_LABELS: Record<GuestEmailKind, string> = {
  CONFIRMATION: "Registration email",
  REMINDER_DAY: "Reminder (a day before)",
  REMINDER_HOUR: "Reminder (an hour before)",
  MATERIALS: "New materials",
  CHANGED: "Event changed",
  CANCELLED: "Event cancelled",
};

export const MAX_EMAIL_ATTEMPTS = 4;
const RETRY_AFTER_MINUTES = [2, 15, 60]; // after the 1st, 2nd and 3rd failure
const LEASE_MS = 5 * 60e3; // a sender that dies mid-way lets go after this
const BATCH_SIZE = 50;
/** The hour-before reminder goes out from 70 minutes before (the scheduler may run every 10 to 15 minutes). */
export const HOUR_REMINDER_WINDOW_MS = 70 * 60e3;
/** No day-before reminder once the event is this close (the hour-before one covers it). */
const DAY_REMINDER_CUTOFF_MS = 2 * 3600e3;

const when = (d: Date) => {
  const p = dateParts(d);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.time}`;
};
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Queueing ----------

type NewEmail = {
  eventId: string;
  registrationId: string;
  kind: GuestEmailKind;
  dedupeKey?: string;
  detail?: Prisma.InputJsonValue;
};

/** Adds emails to the log, to be sent. Ones whose dedupeKey is already there are left out. Returns how many were added. */
export async function queueGuestEmails(rows: NewEmail[]) {
  if (!rows.length) return 0;
  const { count } = await prisma.guestEmail.createMany({ data: rows, skipDuplicates: true });
  return count;
}

/**
 * One email of this kind to every confirmed guest of the event. Returns how many guests. Guests who paid aren't sent
 * CANCELLED: they get the buyers' cancellation email, which is about their refund.
 */
export async function queueForAllGuests(eventId: string, kind: GuestEmailKind, detail?: Prisma.InputJsonValue) {
  const regs = await prisma.registration.findMany({
    where: { eventId, status: "CONFIRMED", ...(kind === "CANCELLED" ? { orderId: null } : {}) },
    select: { id: true },
  });
  await queueGuestEmails(regs.map((r) => ({ eventId, registrationId: r.id, kind, detail })));
  return regs.length;
}

/**
 * Sends one email straight away (e.g. the organizer pressed "Send link again"). True if it went out.
 * If it didn't, it stays in the log and is tried again later.
 */
export async function sendGuestEmailNow(registrationId: string, kind: GuestEmailKind, detail?: Prisma.InputJsonValue) {
  const reg = await prisma.registration.findUnique({ where: { id: registrationId }, select: { eventId: true } });
  if (!reg) return false;
  const row = await prisma.guestEmail.create({ data: { eventId: reg.eventId, registrationId, kind, detail }, select: { id: true } });
  await deliverGuestEmails({ ids: [row.id] });
  const after = await prisma.guestEmail.findUnique({ where: { id: row.id }, select: { status: true } });
  return after?.status === "SENT";
}

/** "You're registered", with the button to the guest page. */
export const sendGuestConfirmation = (registrationId: string) => sendGuestEmailNow(registrationId, "CONFIRMATION");

/**
 * "Lost your link?": one email listing the guest page of every event this address is registered for that
 * hasn't ended. The links go only to the inbox, never on screen, and the page says the same thing whether or
 * not any exist, so typing someone else's email reveals nothing.
 */
export async function sendGuestLinks(rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  const regs = await prisma.registration.findMany({
    where: { email, status: "CONFIRMED", event: { status: "APPROVED", published: true, cancelledAt: null, access: { not: "PUBLIC" } } },
    include: { event: { select: { title: true, startsAt: true, endsAt: true, organizer: { select: { name: true } } } } },
    orderBy: { event: { startsAt: "asc" } },
    take: 40,
  });
  const upcoming = regs.filter((r) => !hasEnded(r.event)).slice(0, 20);
  if (!upcoming.length) return 0;
  const many = upcoming.length > 1;
  const { html, text } = layout({
    heading: many ? "Your events on Look4Event" : `Your guest link for ${upcoming[0].event.title}`,
    paragraphs: [
      many
        ? `Here are the ${upcoming.length} online events you're registered for. Each link opens your guest page, with the meeting link and everything the organizer shares.`
        : "This opens your guest page, with the meeting link and everything the organizer shares.",
      "These links only work for you. Please don't forward this email.",
    ],
    links: upcoming.map((r) => ({
      label: r.event.title,
      note: `${when(r.event.startsAt)} (Lagos time) · by ${r.event.organizer.name}`,
      href: guestPagePath(r.id),
    })),
    footer: "Someone (hopefully you) asked for these links on look4event.com/guest. Didn't ask? You can ignore this email.",
  });
  await sendEmails([{ to: email, subject: many ? "Your Look4Event guest links" : `Your guest link: ${upcoming[0].event.title}`, html, text }]);
  return upcoming.length;
}

/**
 * Queues the day-before and hour-before reminders that are due. Safe to run as often as you like: each guest
 * gets each reminder once per start time (moving the event sends them again for the new time).
 * `dayLookaheadMs` is how far ahead the day-before reminder looks: 24 hours when this runs every few minutes;
 * the once-a-day job looks further so no event is missed.
 */
export async function queueReminders(now = new Date(), dayLookaheadMs = 24 * 3600e3) {
  const horizon = Math.max(dayLookaheadMs, HOUR_REMINDER_WINDOW_MS);
  const events = await prisma.event.findMany({
    where: {
      access: { not: "PUBLIC" },
      status: "APPROVED",
      published: true,
      cancelledAt: null,
      startsAt: { gt: now, lte: new Date(now.getTime() + horizon) },
    },
    select: { id: true, startsAt: true, registrations: { where: { status: "CONFIRMED" }, select: { id: true, createdAt: true } } },
  });
  const rows: NewEmail[] = [];
  for (const e of events) {
    const left = e.startsAt.getTime() - now.getTime();
    const start = e.startsAt.toISOString();
    for (const r of e.registrations) {
      const age = now.getTime() - r.createdAt.getTime();
      if (left <= HOUR_REMINDER_WINDOW_MS) {
        // Not to someone who registered minutes ago: they've just had their registration email.
        if (age >= 20 * 60e3) {
          rows.push({ eventId: e.id, registrationId: r.id, kind: "REMINDER_HOUR", dedupeKey: `hour:${r.id}:${start}`, detail: { startsAt: start } });
        }
      } else if (left > DAY_REMINDER_CUTOFF_MS && left <= dayLookaheadMs && age >= 2 * 3600e3) {
        rows.push({ eventId: e.id, registrationId: r.id, kind: "REMINDER_DAY", dedupeKey: `day:${r.id}:${start}`, detail: { startsAt: start } });
      }
    }
  }
  return queueGuestEmails(rows);
}

// ---------- Building each email ----------

const emailInclude = {
  registration: {
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      order: { select: { amountKobo: true, reference: true } },
      event: {
        select: {
          title: true,
          startsAt: true,
          endsAt: true,
          cancelledAt: true,
          cancelReason: true,
          organizer: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.GuestEmailInclude;
type Loaded = Prisma.GuestEmailGetPayload<{ include: typeof emailInclude }>;

const detailOf = (row: Loaded) => (row.detail && typeof row.detail === "object" ? (row.detail as Record<string, unknown>) : {});

/** The email for one log row, or null if it's no longer needed (guest removed, event cancelled or moved, too late). */
export function buildGuestEmail(row: Loaded, now = new Date()): Email | null {
  const reg = row.registration;
  const event = reg.event;
  if (reg.status !== "CONFIRMED") return null;
  const kind = row.kind as GuestEmailKind;
  if (kind === "CANCELLED" ? !event.cancelledAt : event.cancelledAt) return null;
  const detail = detailOf(row);
  const page = guestPagePath(reg.id);
  const hi = `Hi ${firstName(reg.name)},`;
  const footer = `You're getting this because you registered for ${event.title} on Look4Event. Lost your link? Go to look4event.com/guest to get it again.`;
  const details: [string, string][] = [
    ["When", `${when(event.startsAt)} (Lagos time)`],
    ["Where", ONLINE_VENUE],
    ["Organizer", event.organizer.name],
  ];
  const left = event.startsAt.getTime() - now.getTime();
  const movedSince = typeof detail.startsAt === "string" && detail.startsAt !== event.startsAt.toISOString();
  const make = (subject: string, body: Parameters<typeof layout>[0]): Email => ({ to: reg.email, subject, ...layout(body) });

  switch (kind) {
    case "CONFIRMATION":
      if (hasEnded(event)) return null;
      return make(`You're registered: ${event.title}`, {
        heading: `You're registered for ${event.title}`,
        paragraphs: [
          `${hi} your place is confirmed.`,
          "Your guest page has the meeting link and everything the organizer shares. Keep this email: the button only works for you.",
        ],
        details: reg.order ? [...details, ["Paid", money(reg.order.amountKobo)], ["Reference", reg.order.reference]] : details,
        button: { label: "Open my guest page", href: page },
        footer,
      });
    case "REMINDER_DAY":
      if (movedSince || left <= DAY_REMINDER_CUTOFF_MS) return null;
      return make(`Coming up: ${event.title}`, {
        heading: `${event.title} is coming up`,
        paragraphs: [
          `${hi} a reminder that ${event.title} starts on ${when(event.startsAt)} (Lagos time).`,
          "Your guest page has the meeting link and anything the organizer has shared. You can add the event to your calendar there too.",
        ],
        details,
        button: { label: "Open my guest page", href: page },
        footer,
      });
    case "REMINDER_HOUR":
      if (movedSince || left <= 0) return null;
      return make(`Starting soon: ${event.title}`, {
        heading: `${event.title} starts at ${dateParts(event.startsAt).time}`,
        paragraphs: [
          `${hi} ${event.title} starts in about ${Math.max(5, Math.round(left / 60e3 / 5) * 5)} minutes.`,
          "Open your guest page a few minutes early and press Join meeting.",
        ],
        details,
        button: { label: "Open my guest page", href: page },
        footer,
      });
    case "MATERIALS": {
      if (hasEnded(event) && !detail.afterEnd) return null;
      const titles = Array.isArray(detail.titles) ? detail.titles.filter((t): t is string => typeof t === "string") : [];
      const more = typeof detail.more === "number" ? detail.more : 0;
      return make(`New from ${event.organizer.name}: ${event.title}`, {
        heading: `New on your guest page`,
        paragraphs: [
          `${hi} ${event.organizer.name} added or updated things for ${event.title}.`,
          ...titles.map((t) => `• ${t}`),
          ...(more > 0 ? [`and ${more} more.`] : []),
          "Open your guest page to see them.",
        ],
        button: { label: "Open my guest page", href: page },
        footer,
      });
    }
    case "CHANGED": {
      if (hasEnded(event)) return null;
      const changes = Array.isArray(detail.changes) ? detail.changes.filter((t): t is string => typeof t === "string") : [];
      if (!changes.length) return null;
      return make(`Changed: ${event.title}`, {
        heading: `Update: ${event.title}`,
        paragraphs: [`${hi} the organizer changed some details.`, ...changes, reg.order
            ? "Your place is still confirmed. If the start time moved and you can't make it, you can ask for a full refund from Ticket history before the event starts."
            : "Your place is still confirmed. You don't need to register again."],
        details,
        button: { label: "Open my guest page", href: page },
        footer,
      });
    }
    case "CANCELLED":
      return make(`Cancelled: ${event.title}`, {
        heading: `${event.title} has been cancelled`,
        paragraphs: [
          `${hi} sorry: the organizer cancelled ${event.title} (${when(event.startsAt)}).`,
          ...(event.cancelReason ? [`Reason: ${event.cancelReason}`] : []),
          "You don't need to do anything.",
        ],
        footer,
      });
    default:
      return null;
  }
}

// ---------- Sending ----------

/**
 * Sends the emails in the log that are due: all of them, or only these `ids`, or only this event's.
 * Stops after `limit` emails or `budgetMs`, whichever comes first; the rest go out on the next run.
 * Two senders running at once never send the same email twice.
 */
export async function deliverGuestEmails(opts: { ids?: string[]; eventId?: string; limit?: number; budgetMs?: number } = {}) {
  const started = Date.now();
  const limit = opts.limit ?? 500;
  const budget = opts.budgetMs ?? 40e3;
  const totals = { sent: 0, retrying: 0, failed: 0, skipped: 0 };
  let looked = 0;
  while (looked < limit && Date.now() - started < budget) {
    const now = new Date();
    const due = {
      status: "PENDING",
      nextAttemptAt: { lte: now },
      ...(opts.ids ? { id: { in: opts.ids } } : {}),
      ...(opts.eventId ? { eventId: opts.eventId } : {}),
    } satisfies Prisma.GuestEmailWhereInput;
    const candidates = await prisma.guestEmail.findMany({
      where: due,
      orderBy: { nextAttemptAt: "asc" },
      take: Math.min(BATCH_SIZE, limit - looked),
      select: { id: true },
    });
    if (!candidates.length) break;
    looked += candidates.length;
    const claimId = randomUUID();
    await prisma.guestEmail.updateMany({
      where: { ...due, id: { in: candidates.map((c) => c.id) } },
      data: { claimId, nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
    });
    const rows = await prisma.guestEmail.findMany({ where: { claimId }, include: emailInclude });
    if (!rows.length) continue;

    const skip: string[] = [];
    const toSend: { row: Loaded; email: Email }[] = [];
    for (const row of rows) {
      const email = buildGuestEmail(row, now);
      if (email) toSend.push({ row, email });
      else skip.push(row.id);
    }
    if (skip.length) {
      await prisma.guestEmail.updateMany({ where: { id: { in: skip } }, data: { status: "SKIPPED", claimId: null } });
      totals.skipped += skip.length;
    }
    if (!toSend.length) continue;

    const results = await sendEmails(toSend.map((t) => t.email));
    const sentIds = toSend.filter((_, i) => results[i]?.ok).map((t) => t.row.id);
    if (sentIds.length) {
      await prisma.guestEmail.updateMany({
        where: { id: { in: sentIds } },
        data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, lastError: null, claimId: null },
      });
      totals.sent += sentIds.length;
    }
    for (const [i, { row }] of toSend.entries()) {
      const result = results[i];
      if (!result || result.ok) continue;
      const attempts = row.attempts + 1;
      const giveUp = attempts >= MAX_EMAIL_ATTEMPTS;
      await prisma.guestEmail.update({
        where: { id: row.id },
        data: {
          attempts,
          lastError: result.error,
          claimId: null,
          ...(giveUp
            ? { status: "FAILED" }
            : { nextAttemptAt: new Date(Date.now() + RETRY_AFTER_MINUTES[attempts - 1] * 60e3) }),
        },
      });
      if (giveUp) totals.failed++;
      else totals.retrying++;
    }
    await pause(600); // stay under the email service's requests-per-second limit
  }
  return totals;
}

// ---------- For the organizer ----------

export type GuestEmailProblem = {
  id: string;
  kind: GuestEmailKind;
  label: string;
  guestName: string;
  guestEmail: string;
  status: "FAILED" | "RETRYING";
  attempts: number;
  error: string | null;
  at: string;
};

export type GuestEmailSummary = {
  sent: number;
  waiting: number;
  failed: number;
  problems: GuestEmailProblem[];
  lastMaterialsEmailAt: string | null;
};

/** How this event's guest emails are going: totals, and the ones that failed or are being tried again. */
export async function guestEmailSummary(eventId: string): Promise<GuestEmailSummary> {
  const [groups, problems, lastMaterials] = await Promise.all([
    prisma.guestEmail.groupBy({ by: ["status"], where: { eventId }, _count: { _all: true } }),
    prisma.guestEmail.findMany({
      where: { eventId, OR: [{ status: "FAILED" }, { status: "PENDING", attempts: { gt: 0 } }] },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { registration: { select: { name: true, email: true } } },
    }),
    prisma.guestEmail.findFirst({ where: { eventId, kind: "MATERIALS" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  const count = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return {
    sent: count("SENT"),
    waiting: count("PENDING"),
    failed: count("FAILED"),
    problems: problems.map((p) => ({
      id: p.id,
      kind: p.kind as GuestEmailKind,
      label: GUEST_EMAIL_LABELS[p.kind as GuestEmailKind] ?? p.kind,
      guestName: p.registration.name,
      guestEmail: p.registration.email,
      status: p.status === "FAILED" ? "FAILED" : "RETRYING",
      attempts: p.attempts,
      error: p.lastError,
      at: p.createdAt.toISOString(),
    })),
    lastMaterialsEmailAt: lastMaterials?.createdAt.toISOString() ?? null,
  };
}

/** Tries failed emails again now: one (`id`) or all of the event's. Returns how many went out. */
export async function retryGuestEmails(eventId: string, id?: string) {
  const where = { eventId, ...(id ? { id } : {}), OR: [{ status: "FAILED" }, { status: "PENDING", attempts: { gt: 0 } }] } satisfies Prisma.GuestEmailWhereInput;
  const rows = await prisma.guestEmail.findMany({ where, select: { id: true }, take: 200 });
  if (!rows.length) throw new UserError(id ? "That email isn't waiting to be sent again" : "There are no failed emails to send again", 404);
  const ids = rows.map((r) => r.id);
  await prisma.guestEmail.updateMany({
    where: { id: { in: ids }, claimId: null },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lastError: null },
  });
  return deliverGuestEmails({ ids, budgetMs: 25e3 });
}

/** Material titles guests can open now, for the "New on your guest page" email. */
export async function materialsNotice(eventId: string) {
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: eventId },
    select: { startsAt: true, endsAt: true, materials: { orderBy: { position: "asc" }, select: { title: true, release: true, releaseAt: true } } },
  });
  const open = event.materials.filter((m) => isReleased(m, event));
  return { titles: open.slice(0, 8).map((m) => m.title), more: Math.max(0, open.length - 8), afterEnd: hasEnded(event), open: open.length };
}
