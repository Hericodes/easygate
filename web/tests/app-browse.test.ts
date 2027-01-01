import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { guestToken, newRowId, tokenHashFor } from "@/lib/guest-tokens";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: async () => signedIn,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }), cookies: async () => ({ get: () => undefined }) }));
const { GET: home } = await import("@/app/api/home/route");
const { GET: list } = await import("@/app/api/events/route");
const { GET: page } = await import("@/app/api/events/[slug]/route");
const { GET: invite } = await import("@/app/api/invites/[token]/route");
const { GET: organizerPage } = await import("@/app/api/organizers/[id]/route");
const { POST: register } = await import("@/app/api/register/route");

const json = async (res: Response | Promise<Response>) => (await res).json();
const open = (slug: string) => page(new Request("http://x"), { params: Promise.resolve({ slug }) });
const openInvite = (token: string) => invite(new Request("http://x"), { params: Promise.resolve({ token }) });
const slugs = (events: { slug: string }[]) => events.map((e) => e.slug);

/** A copy of an event with other settings (and its own ticket type). */
async function copyOf(eventId: string, data: Record<string, unknown>) {
  const { id: _id, ...rest } = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  return prisma.event.create({
    data: { ...rest, ...data, slug: String(data.slug), ticketTypes: { create: { name: "Guest", priceKobo: 0, quantity: 5 } } },
    include: { ticketTypes: true },
  });
}

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

describe("home and lists", () => {
  it("home has the top events, the next ones and how many there are", async () => {
    const { event } = await makeEvent();
    const popular = await copyOf(event.id, { slug: "popular", reviewNote: "internal note" });
    await prisma.ticketType.updateMany({ where: { eventId: popular.id }, data: { sold: 4 } });
    await copyOf(event.id, { slug: "secret", access: "PRIVATE" });
    const body = await json(home(new Request("http://x/api/home")));
    expect(body).toMatchObject({ campus: { code: "OOU" }, total: 2 });
    expect(slugs(body.top)).toEqual(["popular", event.slug]);
    expect(body.top[0]).toMatchObject({ going: 4, thisWeek: true });
    expect(slugs(body.events).sort()).toEqual([event.slug, "popular"].sort());
    expect(JSON.stringify(body)).not.toContain("internal note");
  });

  it("code-only events are listed only for app versions that can register guests", async () => {
    const { event, organizer } = await makeEvent();
    await copyOf(event.id, { slug: "coded", access: "CODE" });
    expect(await json(list(new Request("http://x/api/events")))).toMatchObject({ total: 1, events: [{ slug: event.slug }] });
    const all = await json(list(new Request("http://x/api/events?online=1")));
    expect(all.total).toBe(2);
    expect(slugs(all.events)).toContain("coded");
    const theirs = async (query: string) =>
      slugs((await json(organizerPage(new Request(`http://x/${query}`), { params: Promise.resolve({ id: organizer.id }) }))).events);
    expect(await theirs("")).toEqual([event.slug]);
    expect((await theirs("?online=1")).sort()).toEqual([event.slug, "coded"].sort());
  });
});

describe("an event's page", () => {
  it("has the organizer, and nothing internal", async () => {
    const { event, organizer } = await makeEvent();
    await prisma.event.update({ where: { id: event.id }, data: { reviewNote: "internal note" } });
    await prisma.follow.create({ data: { followerId: (await makeUser()).id, organizerId: organizer.id } });
    const body = await json(open(event.slug));
    expect(body).toMatchObject({
      event: { slug: event.slug, campusName: "Olabisi Onabanjo University", organizer: { id: organizer.id, verified: true, followers: 1, closed: false } },
      saved: false,
      following: false,
      canManage: false,
      review: null,
      mine: null,
      registration: null,
    });
    const text = JSON.stringify(body);
    expect(text).not.toContain("internal note");
    expect(text).not.toContain(organizer.email);
  });

  it("before approval only its organizer and admins see it, with the reason it was rejected", async () => {
    const { event, organizer } = await makeEvent();
    await prisma.event.update({ where: { id: event.id }, data: { status: "REJECTED", reviewNote: "Add the venue" } });
    expect((await open(event.slug)).status).toBe(404);
    signedIn = await makeUser();
    expect((await open(event.slug)).status).toBe(404);
    for (const viewer of [organizer, await makeUser({ role: "ADMIN" })]) {
      signedIn = viewer;
      expect(await json(open(event.slug))).toMatchObject({ canManage: true, review: { status: "REJECTED", note: "Add the venue" }, mine: null });
    }
  });

  it("shows what you already have for it", async () => {
    const { event, ticketType } = await makeEvent({ priceKobo: 0 });
    signedIn = await makeUser();
    const order = await prisma.order.create({
      data: { reference: "r1", quantity: 1, amountKobo: 0, status: "PAID", userId: signedIn.id, eventId: event.id, ticketTypeId: ticketType.id },
    });
    await prisma.ticket.create({ data: { code: "EG-TEST-1", orderId: order.id, userId: signedIn.id, eventId: event.id, ticketTypeId: ticketType.id } });
    expect(await json(open(event.slug))).toMatchObject({ mine: { tickets: [{ code: "EG-TEST-1", status: "valid" }], guestPath: null } });
    signedIn = await makeUser();
    expect(await json(open(event.slug))).toMatchObject({ mine: { tickets: [], guestPath: null } });
  });

  it("says if guests can still register for a code-only event", async () => {
    const { event } = await makeEvent();
    const coded = await copyOf(event.id, { slug: "coded", access: "CODE" });
    expect(await json(open("coded"))).toMatchObject({ registration: { state: "open", ticketTypes: [{ id: coded.ticketTypes[0].id, left: 5 }] } });
    await prisma.ticketType.updateMany({ where: { eventId: coded.id }, data: { sold: 5 } });
    expect(await json(open("coded"))).toMatchObject({ registration: { state: "full" } });
  });
});

describe("a private event's invite link", () => {
  async function invited(kind: "SHARED" | "PERSONAL") {
    const { event, organizer } = await makeEvent();
    const secret = await copyOf(event.id, { slug: "secret", access: "PRIVATE", linkMode: kind });
    const id = newRowId();
    await prisma.eventInvite.create({
      data: { id, kind, email: kind === "PERSONAL" ? "guest@test.local" : null, tokenHash: tokenHashFor("invite", id), eventId: secret.id },
    });
    return { secret, organizer, id, token: guestToken("invite", id) };
  }

  it("opens the event without using the link up", async () => {
    const { secret, organizer, token, id } = await invited("PERSONAL");
    const body = await json(openInvite(token));
    expect(body).toMatchObject({
      event: { title: secret.title, organizer: { name: organizer.name } },
      used: false,
      guestPath: null,
      email: "guest@test.local",
      state: "open",
      ticketTypes: [{ left: 5 }],
    });
    expect(JSON.stringify(body)).not.toContain(organizer.email);
    expect((await prisma.eventInvite.findUniqueOrThrow({ where: { id } })).status).toBe("ACTIVE");
  });

  it("gives every bad link the same answer", async () => {
    const { token, id } = await invited("SHARED");
    expect((await openInvite("nope")).status).toBe(404);
    await prisma.eventInvite.update({ where: { id }, data: { status: "CANCELLED" } });
    const res = await openInvite(token);
    expect([res.status, (await res.json()).error]).toEqual([404, "This event is not available"]);
  });

  it("takes the person who used a personal link to their guest page, and nobody else", async () => {
    const { token } = await invited("PERSONAL");
    signedIn = await makeUser();
    const registered = await json(
      register(new Request("http://x", { method: "POST", body: JSON.stringify({ invite: token }) })),
    );
    expect(registered.guestPath).toMatch(/^\/guest\//);
    expect(await json(openInvite(token))).toMatchObject({ used: true, guestPath: registered.guestPath });
    signedIn = await makeUser();
    expect(await json(openInvite(token))).toMatchObject({ used: true, guestPath: null, email: null });
  });
});
