import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { hostingFeeKobo } from "@/lib/pricing";
import { listUpcomingEvents } from "@/lib/events";
import { createOrder } from "@/lib/tickets";
import { updateEvent } from "@/lib/event-manage";
import { FeeTopUpError, startActivation, confirmActivation } from "@/lib/activation";
import { inviteByToken, registerWithCode, registerWithInvite, registrationByToken, NotAvailableError } from "@/lib/guests";
import { guestToken } from "@/lib/guest-tokens";
import { addInvites, changeInvite, changeSharedLink, createAccessCode, guestsCsv, listGuests, parseEmails, removeGuest } from "@/lib/event-access";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));

const { POST: createEvent } = await import("@/app/api/events/route");
const { GET: getEvent } = await import("@/app/api/events/[slug]/route");

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

const rid = () => crypto.randomBytes(4).toString("hex");

/** An approved online event (one free "Guest" type). */
async function guestEvent(over: { access?: "CODE" | "PRIVATE"; linkMode?: "PERSONAL" | "SHARED" | null; limit?: number; closesAt?: Date } = {}) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const access = over.access ?? "PRIVATE";
  const event = await prisma.event.create({
    data: {
      slug: `online-${rid()}`,
      title: "Team Sync",
      description: "A private meeting",
      category: "CONFERENCE",
      campus: "OOU",
      venue: "Online",
      startsAt: new Date(Date.now() + 3 * 24 * 3600e3),
      endsAt: new Date(Date.now() + 3 * 24 * 3600e3 + 2 * 3600e3),
      status: "APPROVED",
      maxPerUser: 1,
      access,
      linkMode: access === "PRIVATE" ? (over.linkMode === undefined ? "PERSONAL" : over.linkMode) : null,
      registrationClosesAt: over.closesAt ?? null,
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Guest", priceKobo: 0, quantity: over.limit ?? 50 } },
      guestInfo: { create: { meetingUrl: "https://meet.google.com/abc-defg-hij" } },
    },
    include: { ticketTypes: true },
  });
  return { event, organizer, ticketType: event.ticketTypes[0] };
}

const guest = (email = `${rid()}@guest.test`, visitor = "1.2.3.4") => ({ name: "Ada Obi", email, visitor });

async function personalInvite(eventId: string, email = `${rid()}@guest.test`) {
  await addInvites(eventId, [email], false);
  const invite = await prisma.eventInvite.findFirstOrThrow({ where: { eventId, email }, orderBy: { createdAt: "desc" } });
  return { invite, token: guestToken("invite", invite.id), email };
}

describe("hosting fee tiers", () => {
  it("charges free online events by guest limit, N500 for free public events and nothing for paid ones", () => {
    const free = (quantity: number) => [{ priceKobo: 0, quantity }];
    expect(hostingFeeKobo("PRIVATE", free(50))).toBe(100_00);
    expect(hostingFeeKobo("CODE", free(51))).toBe(500_00);
    expect(hostingFeeKobo("PRIVATE", free(300))).toBe(500_00);
    expect(hostingFeeKobo("PRIVATE", free(301))).toBe(1_000_00);
    expect(hostingFeeKobo("PUBLIC", free(5000))).toBe(500_00);
    expect(hostingFeeKobo("PUBLIC", [{ priceKobo: 100_000, quantity: 50 }])).toBe(0);
  });

  it("creates a private event as online, one per person, waiting for its N100 fee", async () => {
    signedIn = await makeUser({ role: "ORGANIZER" });
    const res = await createEvent(
      new Request("http://localhost/api/events", {
        method: "POST",
        body: JSON.stringify({
          title: "Board meeting",
          description: "Quarterly board meeting",
          category: "CONFERENCE",
          startsAt: new Date(Date.now() + 864e5).toISOString(),
          endsAt: new Date(Date.now() + 864e5 + 3600e3).toISOString(),
          access: "PRIVATE",
          meetingUrl: "https://zoom.us/j/123",
          ticketTypes: [{ name: "Guest", priceNaira: 0, quantity: 40 }],
        }),
      }),
    );
    expect(res.status).toBe(200);
    const { event, needsActivation } = await res.json();
    expect(needsActivation).toBe(true);
    const saved = await prisma.event.findUniqueOrThrow({ where: { id: event.id }, include: { guestInfo: true } });
    expect(saved).toMatchObject({ status: "UNPAID", venue: "Online", maxPerUser: 1, linkMode: "PERSONAL" });
    expect(saved.guestInfo?.meetingUrl).toBe("https://zoom.us/j/123");
    // The meeting link isn't part of what the route sends back.
    expect(JSON.stringify(event)).not.toContain("zoom.us");
    const activation = await startActivation(saved, signedIn.id);
    expect(activation.amountKobo).toBe(100_00);
  });

  it("asks for the difference before raising a paid N100 event above 50 guests", async () => {
    const { event, organizer, ticketType } = await guestEvent({ limit: 50 });
    const a = await prisma.eventActivation.create({ data: { reference: `L4E_ACT_${rid()}`, amountKobo: 100_00, eventId: event.id, userId: organizer.id } });
    await confirmActivation(a.reference, 100_00);
    const edit = (quantity: number) =>
      updateEvent(event.id, organizer, {
        title: event.title,
        description: event.description,
        category: event.category,
        startsAt: event.startsAt,
        endsAt: event.endsAt!,
        access: "PRIVATE",
        linkMode: "PERSONAL",
        ticketTypes: [{ id: ticketType.id, name: "Guest", priceNaira: 0, quantity }],
      });
    const err = await edit(60).catch((e) => e);
    expect(err).toBeInstanceOf(FeeTopUpError);
    expect(err.amountKobo).toBe(400_00);
    expect((await startActivation(event, organizer.id, err.target)).amountKobo).toBe(400_00);
    await expect(edit(50)).resolves.toBeTruthy();
  });

  it("keeps an event public once it has ticket orders", async () => {
    const { event, organizer, ticketType } = await makeEvent({ priceKobo: 0 });
    await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 });
    await expect(
      updateEvent(event.id, organizer, {
        title: event.title,
        description: event.description,
        category: event.category,
        startsAt: event.startsAt,
        endsAt: new Date(event.startsAt.getTime() + 3600e3),
        access: "PRIVATE",
        ticketTypes: [{ id: ticketType.id, name: ticketType.name, priceNaira: 0, quantity: ticketType.quantity }],
      }),
    ).rejects.toThrow(/has to stay public/);
  });
});

describe("private events stay private", () => {
  it("never lists a private event or serves it by slug; code-only events are listed on the website, not in the app", async () => {
    const { event: priv } = await guestEvent({ access: "PRIVATE" });
    const { event: code } = await guestEvent({ access: "CODE" });
    const site = (await listUpcomingEvents({})).events.map((e) => e.id);
    expect(site).toContain(code.id);
    expect(site).not.toContain(priv.id);
    expect((await listUpcomingEvents({ publicOnly: true })).events.map((e) => e.id)).not.toContain(code.id);

    const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
    expect((await getEvent(new Request("http://x"), ctx(priv.slug))).status).toBe(404);
    const res = await getEvent(new Request("http://x"), ctx(code.slug));
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain("meet.google.com");
  });

  it("refuses ticket orders on private and code-only events", async () => {
    const { ticketType } = await guestEvent({ access: "CODE" });
    await expect(createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 1 })).rejects.toThrow(/access code/);
  });

  it("treats wrong, cancelled and switched-off links the same", async () => {
    const { event } = await guestEvent();
    const { invite, token } = await personalInvite(event.id);
    expect(await inviteByToken(token)).not.toBeNull();
    expect(await inviteByToken("x".repeat(43))).toBeNull();
    expect(await inviteByToken("not-a-token")).toBeNull();
    await changeInvite(event.id, invite.id, "cancel");
    expect(await inviteByToken(token)).toBeNull();
    await expect(registerWithInvite(token, guest())).rejects.toBeInstanceOf(NotAvailableError);
  });
});

describe("registering through an invite link", () => {
  it("opening a personal link doesn't use it; registering does, once", async () => {
    const { event, ticketType } = await guestEvent();
    const { token } = await personalInvite(event.id);
    await inviteByToken(token);
    await inviteByToken(token);
    const first = await registerWithInvite(token, guest());
    expect(first.kind).toBe("registered");
    await expect(registerWithInvite(token, guest())).rejects.toThrow(/already been used/);
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } })).sold).toBe(1);
  });

  it("one registration per email: a second try only says 'check your email'", async () => {
    const { event } = await guestEvent({ linkMode: "SHARED" });
    await changeSharedLink(event.id, "create");
    const shared = await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id, kind: "SHARED" } });
    const token = guestToken("invite", shared.id);
    const first = await registerWithInvite(token, guest("Ada@Example.com"));
    const again = await registerWithInvite(token, guest("  ada@example.COM "));
    expect(first.kind).toBe("registered");
    expect(again).toEqual({ kind: "already", registrationId: first.kind === "registered" ? first.registrationId : null });
    expect(await prisma.registration.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("a replaced or switched-off shared link stops working; personal links stop when the event moves to a shared link", async () => {
    const { event } = await guestEvent({ linkMode: "SHARED" });
    await changeSharedLink(event.id, "create");
    const old = guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id } })).id);
    await changeSharedLink(event.id, "replace");
    expect(await inviteByToken(old)).toBeNull();
    const fresh = guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id, status: "ACTIVE" } })).id);
    expect(await inviteByToken(fresh)).not.toBeNull();
    await changeSharedLink(event.id, "off");
    expect(await inviteByToken(fresh)).toBeNull();

    const { event: e2 } = await guestEvent({ linkMode: "PERSONAL" });
    const { token } = await personalInvite(e2.id);
    await prisma.event.update({ where: { id: e2.id }, data: { linkMode: "SHARED" } });
    expect(await inviteByToken(token)).toBeNull();
  });

  it("stops at the guest limit and after registration closes", async () => {
    const { event } = await guestEvent({ limit: 1, linkMode: "SHARED" });
    await changeSharedLink(event.id, "create");
    const token = guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id } })).id);
    const results = await Promise.allSettled([registerWithInvite(token, guest()), registerWithInvite(token, guest())]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { message: "Registration is full." } });

    const { event: closed } = await guestEvent({ linkMode: "SHARED", closesAt: new Date(Date.now() - 1000) });
    await changeSharedLink(closed.id, "create");
    const t2 = guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId: closed.id } })).id);
    await expect(registerWithInvite(t2, guest())).rejects.toThrow("Registration has closed.");
  });
});

describe("access codes", () => {
  it("ignores case and spaces, counts a use only on registration, and stops when used up", async () => {
    const { event } = await guestEvent({ access: "CODE" });
    await createAccessCode(event.id, { code: "team-2027", maxUses: 1 });
    const r = await registerWithCode(event.slug, { ...guest(), code: "  Team-2027 " });
    expect(r.kind).toBe("registered");
    await expect(registerWithCode(event.slug, { ...guest(), code: "TEAM-2027" })).rejects.toThrow(/used up/);
  });

  it("explains expired and switched-off codes", async () => {
    const { event } = await guestEvent({ access: "CODE" });
    const c = await createAccessCode(event.id, { code: "OLDCODE" });
    await prisma.accessCode.update({ where: { id: c.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await expect(registerWithCode(event.slug, { ...guest(), code: "oldcode" })).rejects.toThrow("This code has expired. Ask the organizer for a new one.");
    await createAccessCode(event.id, { code: "PAUSED" });
    await prisma.accessCode.updateMany({ where: { code: "PAUSED" }, data: { active: false } });
    await expect(registerWithCode(event.slug, { ...guest(), code: "paused" })).rejects.toThrow(/isn't working right now/);
  });

  it("locks a visitor out after 5 wrong codes, even for the right one", async () => {
    const { event } = await guestEvent({ access: "CODE" });
    await createAccessCode(event.id, { code: "RIGHT1" });
    for (let i = 0; i < 5; i++) {
      await expect(registerWithCode(event.slug, { ...guest(undefined, "9.9.9.9"), code: `WRONG${i}` })).rejects.toThrow(/isn't right/);
    }
    await expect(registerWithCode(event.slug, { ...guest(undefined, "9.9.9.9"), code: "RIGHT1" })).rejects.toThrow(/Too many wrong codes/);
    // Someone else isn't affected.
    expect((await registerWithCode(event.slug, { ...guest(undefined, "8.8.8.8"), code: "RIGHT1" })).kind).toBe("registered");
  });

  it("code-only events need a code; private events can't be reached by slug", async () => {
    const { event } = await guestEvent({ access: "PRIVATE" });
    await expect(registerWithCode(event.slug, { ...guest(), code: "ANY" })).rejects.toBeInstanceOf(NotAvailableError);
  });
});

describe("guest pages and the guest list", () => {
  it("a removed guest loses their guest page at once and frees their place", async () => {
    const { event, ticketType } = await guestEvent();
    const { token } = await personalInvite(event.id);
    const r = await registerWithInvite(token, { ...guest(), phone: "+234 801 234 5678" });
    if (r.kind !== "registered") throw new Error("expected a registration");
    const pageToken = r.guestPath.split("/").pop()!;
    const reg = await registrationByToken(pageToken);
    expect(reg?.event.guestInfo?.meetingUrl).toContain("meet.google.com");
    await removeGuest(event.id, r.registrationId);
    expect(await registrationByToken(pageToken)).toBeNull();
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } })).sold).toBe(0);
  });

  it("stores only hashes of link tokens", async () => {
    const { event } = await guestEvent();
    const { invite, token } = await personalInvite(event.id);
    const r = await registerWithInvite(token, guest());
    const rows = JSON.stringify([await prisma.eventInvite.findMany(), await prisma.registration.findMany()]);
    expect(rows).not.toContain(token);
    if (r.kind === "registered") expect(rows).not.toContain(r.guestPath.split("/").pop()!);
    expect(invite.tokenHash).toHaveLength(64);
  });

  it("reads pasted emails and makes a spreadsheet-safe CSV", async () => {
    expect(parseEmails("Ada <ADA@x.com>, bayo@y.org; not-an-email\nada@x.com")).toEqual(["ada@x.com", "bayo@y.org"]);
    const { event } = await guestEvent({ linkMode: "SHARED" });
    await changeSharedLink(event.id, "create");
    const token = guestToken("invite", (await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id } })).id);
    await registerWithInvite(token, { ...guest(), name: "=HYPERLINK(evil)" });
    const csv = guestsCsv(await listGuests(event.id));
    expect(csv).toContain("'=HYPERLINK(evil)");
    expect(csv).toContain("Shared link");
  });
});
