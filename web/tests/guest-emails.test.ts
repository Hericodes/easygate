import crypto from "crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));

// The email service, simulated: every request is recorded; `reply` decides the answer.
type Sent = { url: string; body: unknown };
const requests: Sent[] = [];
let reply: (url: string, body: unknown) => Response = () => Response.json({ id: "ok" });
const fakeFetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body ?? "null"));
  requests.push({ url: String(url), body });
  return reply(String(url), body);
});

const {
  buildGuestEmail,
  deliverGuestEmails,
  guestEmailSummary,
  queueForAllGuests,
  queueReminders,
  retryGuestEmails,
  sendGuestConfirmation,
  MAX_EMAIL_ATTEMPTS,
} = await import("@/lib/guest-emails");
const { updateEvent } = await import("@/lib/event-manage");
const { POST: emailsRoute } = await import("@/app/api/organizer/events/[id]/emails/route");

const rid = () => crypto.randomBytes(4).toString("hex");
const HOUR = 3600e3;

beforeAll(() => {
  process.env.RESEND_API_KEY = "test-key";
  vi.stubGlobal("fetch", fakeFetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => {
  delete process.env.RESEND_API_KEY;
  vi.unstubAllGlobals();
});
beforeEach(async () => {
  await resetDb();
  requests.length = 0;
  reply = () => Response.json({ id: "ok" });
  signedIn = null;
});

/** An approved private event (fee paid) starting `inMs` from now, with `guests` registered long ago. */
async function eventWithGuests(inMs: number, guests = 1) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const event = await prisma.event.create({
    data: {
      slug: `e-${rid()}`,
      title: "Board Meeting",
      description: "Quarterly",
      category: "CONFERENCE",
      campus: "OOU",
      venue: "Online",
      startsAt: new Date(Date.now() + inMs),
      endsAt: new Date(Date.now() + inMs + 2 * HOUR),
      status: "APPROVED",
      access: "PRIVATE",
      linkMode: "SHARED",
      maxPerUser: 1,
      activationPaidAt: new Date(),
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Guest", priceKobo: 0, quantity: 50 } },
      guestInfo: { create: { meetingUrl: "https://meet.example/old-room" } },
    },
    include: { ticketTypes: true },
  });
  const regs = [];
  for (let i = 0; i < guests; i++) {
    regs.push(
      await prisma.registration.create({
        data: {
          name: `Guest ${i + 1}`,
          email: `g${i}-${rid()}@guest.test`,
          tokenHash: rid() + rid(),
          eventId: event.id,
          ticketTypeId: event.ticketTypes[0].id,
          createdAt: new Date(Date.now() - 3 * 24 * HOUR),
        },
      }),
    );
  }
  return { event, organizer, regs };
}

const emailsTo = () => requests.flatMap((r) => (Array.isArray(r.body) ? r.body : [r.body])) as { to: string[]; subject: string; text: string }[];

describe("reminders", () => {
  it("sends the day-before reminder once, with the guest page button and never the meeting link", async () => {
    const { regs } = await eventWithGuests(20 * HOUR);
    expect(await queueReminders()).toBe(1);
    expect(await queueReminders()).toBe(0); // running again changes nothing
    expect((await deliverGuestEmails()).sent).toBe(1);
    const [email] = emailsTo();
    expect(email.to).toEqual([regs[0].email]);
    expect(email.subject).toBe("Coming up: Board Meeting");
    expect(email.text).toContain("/guest/");
    expect(email.text).not.toContain("meet.example");
    expect((await deliverGuestEmails()).sent).toBe(0);
  });

  it("sends the hour-before reminder instead when the event is close, and nothing to someone who just registered", async () => {
    const { event, regs } = await eventWithGuests(55 * 60e3, 2);
    await prisma.registration.update({ where: { id: regs[1].id }, data: { createdAt: new Date(Date.now() - 5 * 60e3) } });
    expect(await queueReminders()).toBe(1);
    const rows = await prisma.guestEmail.findMany({ where: { eventId: event.id } });
    expect(rows.map((r) => [r.kind, r.registrationId])).toEqual([["REMINDER_HOUR", regs[0].id]]);
  });

  it("skips a reminder for the old time when the event moves, and reminds again for the new time", async () => {
    const { event } = await eventWithGuests(20 * HOUR);
    await queueReminders();
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() + 22 * HOUR) } });
    expect((await deliverGuestEmails()).skipped).toBe(1);
    expect(requests).toHaveLength(0);
    expect(await queueReminders()).toBe(1);
    expect((await deliverGuestEmails()).sent).toBe(1);
  });

  it("skips emails to a removed guest and reminders for a cancelled event", async () => {
    const { event, regs } = await eventWithGuests(20 * HOUR, 2);
    await queueReminders();
    await prisma.registration.update({ where: { id: regs[0].id }, data: { status: "REMOVED" } });
    await prisma.event.update({ where: { id: event.id }, data: { cancelledAt: new Date() } });
    expect(await deliverGuestEmails()).toMatchObject({ sent: 0, skipped: 2 });
  });
});

describe("sending, retrying and failures", () => {
  it("sends many guests' emails in one batch request", async () => {
    const { event } = await eventWithGuests(5 * 24 * HOUR, 3);
    await prisma.event.update({ where: { id: event.id }, data: { cancelledAt: new Date(), cancelReason: "Venue issue" } });
    await queueForAllGuests(event.id, "CANCELLED");
    expect((await deliverGuestEmails()).sent).toBe(3);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toMatch(/\/emails\/batch$/);
    expect(emailsTo()[0].text).toContain("Reason: Venue issue");
  });

  it("tries one by one when the batch is refused, so one bad address doesn't stop the rest", async () => {
    const { event, regs } = await eventWithGuests(5 * 24 * HOUR, 3);
    reply = (url, body) =>
      url.endsWith("/batch")
        ? Response.json({ message: "Invalid `to`" }, { status: 422 })
        : (body as { to: string[] }).to[0] === regs[1].email
          ? Response.json({ message: "Invalid `to`" }, { status: 422 })
          : Response.json({ id: "ok" });
    await queueForAllGuests(event.id, "MATERIALS", { titles: ["Slides"] });
    expect(await deliverGuestEmails()).toMatchObject({ sent: 2, retrying: 1 });
  });

  it("tries a failed email again later, gives up after a few tries, shows it to the organizer, and can send it again", async () => {
    const { event, regs } = await eventWithGuests(5 * 24 * HOUR);
    reply = () => Response.json({ message: "Service down" }, { status: 503 });
    await queueForAllGuests(event.id, "MATERIALS", { titles: ["Slides"] });
    expect((await deliverGuestEmails()).retrying).toBe(1);
    let row = await prisma.guestEmail.findFirstOrThrow({ where: { eventId: event.id } });
    expect(row).toMatchObject({ status: "PENDING", attempts: 1 });
    expect(row.lastError).toContain("503");
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect((await deliverGuestEmails()).retrying).toBe(0); // not due yet

    for (let i = 1; i < MAX_EMAIL_ATTEMPTS; i++) {
      await prisma.guestEmail.update({ where: { id: row.id }, data: { nextAttemptAt: new Date() } });
      await deliverGuestEmails();
    }
    row = await prisma.guestEmail.findFirstOrThrow({ where: { eventId: event.id } });
    expect(row).toMatchObject({ status: "FAILED", attempts: MAX_EMAIL_ATTEMPTS });

    const summary = await guestEmailSummary(event.id);
    expect(summary).toMatchObject({ failed: 1, sent: 0 });
    expect(summary.problems[0]).toMatchObject({ guestEmail: regs[0].email, status: "FAILED", label: "New materials" });

    reply = () => Response.json({ id: "ok" });
    expect((await retryGuestEmails(event.id)).sent).toBe(1);
    expect((await guestEmailSummary(event.id)).problems).toHaveLength(0);
  });

  it("never sends the same email twice when two senders run at once", async () => {
    const { event } = await eventWithGuests(5 * 24 * HOUR, 4);
    await queueForAllGuests(event.id, "MATERIALS", { titles: ["Slides"] });
    const [a, b] = await Promise.all([deliverGuestEmails(), deliverGuestEmails()]);
    expect(a.sent + b.sent).toBe(4);
    expect(emailsTo()).toHaveLength(4);
  });

  it("logs the registration email, and reports whether it went out", async () => {
    const { regs } = await eventWithGuests(5 * 24 * HOUR);
    expect(await sendGuestConfirmation(regs[0].id)).toBe(true);
    reply = () => Response.json({ message: "down" }, { status: 500 });
    expect(await sendGuestConfirmation(regs[0].id)).toBe(false);
    expect(await prisma.guestEmail.count({ where: { registrationId: regs[0].id, status: "SENT" } })).toBe(1);
  });
});

describe("changes and materials", () => {
  it("emails guests when the time or meeting link changes, without the link itself", async () => {
    const { event, organizer } = await eventWithGuests(5 * 24 * HOUR, 2);
    const startsAt = new Date(event.startsAt.getTime() + 3 * HOUR);
    await updateEvent(event.id, organizer, {
      title: event.title,
      description: event.description,
      category: event.category,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * HOUR),
      access: "PRIVATE",
      linkMode: "SHARED",
      meetingUrl: "https://meet.example/new-room",
      ticketTypes: [{ id: event.ticketTypes[0].id, name: "Guest", priceNaira: 0, quantity: 50 }],
    });
    await vi.waitFor(async () => expect(await prisma.guestEmail.count({ where: { eventId: event.id, status: "SENT" } })).toBe(2));
    const email = emailsTo()[0];
    expect(email.subject).toBe("Changed: Board Meeting");
    expect(email.text).toContain("New start time");
    expect(email.text).toContain("meeting link has changed");
    expect(email.text).not.toContain("new-room");
  });

  it("doesn't email guests when nothing they care about changed", async () => {
    const { event, organizer } = await eventWithGuests(5 * 24 * HOUR);
    await updateEvent(event.id, organizer, {
      title: "Board Meeting (Q4)",
      description: event.description,
      category: event.category,
      startsAt: event.startsAt,
      endsAt: event.endsAt!,
      access: "PRIVATE",
      linkMode: "SHARED",
      meetingUrl: "https://meet.example/old-room",
      ticketTypes: [{ id: event.ticketTypes[0].id, name: "Guest", priceNaira: 0, quantity: 50 }],
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(await prisma.guestEmail.count()).toBe(0);
  });

  it("'Email guests' lists only what's open now, and can't be pressed again for 15 minutes", async () => {
    const { event, organizer } = await eventWithGuests(5 * 24 * HOUR, 2);
    const call = () =>
      emailsRoute(new Request("http://x", { method: "POST", body: JSON.stringify({ action: "materials" }) }), { params: Promise.resolve({ id: event.id }) });
    signedIn = organizer;
    expect((await call()).status).toBe(400); // nothing open yet
    await prisma.eventMaterial.createMany({
      data: [
        { eventId: event.id, kind: "LINK", title: "Pre-read", url: "https://example.com/doc", position: 0 },
        { eventId: event.id, kind: "NOTE", title: "Recording", text: "Soon", release: "AFTER_END", position: 1 },
      ],
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ guests: 2, sent: 2 });
    const email = emailsTo()[0];
    expect(email.text).toContain("Pre-read");
    expect(email.text).not.toContain("Recording");
    expect(email.text).not.toContain("example.com/doc");
    expect((await call()).status).toBe(429);

    signedIn = await makeUser({ role: "ORGANIZER" });
    expect((await call()).status).toBe(403); // someone else's event
  });

  it("builds nothing for a kind that no longer applies", async () => {
    const { regs } = await eventWithGuests(30 * 60e3);
    const row = await prisma.guestEmail.create({
      data: { eventId: regs[0].eventId, registrationId: regs[0].id, kind: "REMINDER_DAY" },
      include: { registration: { select: { id: true, name: true, email: true, status: true, order: { select: { amountKobo: true, reference: true } }, event: { select: { title: true, startsAt: true, endsAt: true, cancelledAt: true, cancelReason: true, organizer: { select: { name: true } } } } } } },
    });
    expect(buildGuestEmail(row)).toBeNull(); // too close for a day-before reminder
  });
});
