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
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }), cookies: async () => ({ get: () => undefined }) }));

const requests: { to: string[]; subject: string; text: string }[][] = [];
vi.stubGlobal(
  "fetch",
  vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "null"));
    requests.push(Array.isArray(body) ? body : [body]);
    return Response.json({ id: "ok" });
  }),
);

const { POST: register } = await import("@/app/api/register/route");
const { GET: myTickets } = await import("@/app/api/tickets/route");
const { accountGuestEvents } = await import("@/lib/guests");
const { changeSharedLink } = await import("@/lib/event-access");
const { sendGuestLinks } = await import("@/lib/guest-emails");
const { guestToken } = await import("@/lib/guest-tokens");

const rid = () => crypto.randomBytes(4).toString("hex");

beforeAll(() => {
  process.env.RESEND_API_KEY = "test-key";
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => {
  delete process.env.RESEND_API_KEY;
});
beforeEach(async () => {
  await resetDb();
  signedIn = null;
  requests.length = 0;
});

/** A private event with a shared invite link; returns the link's token. */
async function sharedEvent(over: { guestsNeedAccount?: boolean; title?: string } = {}) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const event = await prisma.event.create({
    data: {
      slug: `a-${rid()}`,
      title: over.title ?? "Strategy Day",
      description: "Planning",
      category: "CONFERENCE",
      campus: "OOU",
      venue: "Online",
      startsAt: new Date(Date.now() + 3 * 864e5),
      endsAt: new Date(Date.now() + 3 * 864e5 + 7200e3),
      status: "APPROVED",
      access: "PRIVATE",
      linkMode: "SHARED",
      maxPerUser: 1,
      guestsNeedAccount: over.guestsNeedAccount ?? false,
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Guest", priceKobo: 0, quantity: 50 } },
    },
  });
  await changeSharedLink(event.id, "create");
  const invite = await prisma.eventInvite.findFirstOrThrow({ where: { eventId: event.id, kind: "SHARED" } });
  return { event, token: guestToken("invite", invite.id) };
}

const post = (body: unknown) => register(new Request("http://x/api/register", { method: "POST", body: JSON.stringify(body) }));
const verifiedUser = async () => {
  const u = await makeUser();
  await prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
  return { ...u, emailVerifiedAt: new Date() };
};

describe("registering with an account", () => {
  it("registers a logged-in user in one tap, with the account's name and email, linked to the account", async () => {
    const { event, token } = await sharedEvent();
    signedIn = await verifiedUser();
    const res = await post({ invite: token });
    expect(res.status).toBe(200);
    expect((await res.json()).guestPath).toMatch(/^\/guest\//);
    const reg = await prisma.registration.findFirstOrThrow({ where: { eventId: event.id } });
    expect(reg).toMatchObject({ userId: signedIn.id, email: signedIn.email.toLowerCase(), name: signedIn.name });
  });

  it("still lets people register without an account, with name and email", async () => {
    const { token } = await sharedEvent();
    expect((await post({ invite: token })).status).toBe(422);
    const res = await post({ invite: token, name: "Ada Obi", email: "ada@guest.test" });
    expect((await res.json()).guestPath).toBeTruthy();
  });

  it("takes the verified owner of an already-registered email straight to their guest page, and links it", async () => {
    const { event, token } = await sharedEvent();
    const user = await verifiedUser();
    await post({ invite: token, name: "Someone", email: user.email });
    signedIn = user;
    const body = await (await post({ invite: token })).json();
    expect(body).toMatchObject({ already: true });
    expect(body.guestPath).toMatch(/^\/guest\//);
    expect((await prisma.registration.findFirstOrThrow({ where: { eventId: event.id } })).userId).toBe(user.id);
  });

  it("only emails the link (never shows it) when the account's email isn't verified", async () => {
    const { event, token } = await sharedEvent();
    const user = await makeUser({ verified: false });
    await post({ invite: token, name: "Someone", email: user.email });
    signedIn = user;
    const body = await (await post({ invite: token })).json();
    expect(body).toMatchObject({ checkEmail: true });
    expect(body.guestPath).toBeUndefined();
    expect((await prisma.registration.findFirstOrThrow({ where: { eventId: event.id } })).userId).toBeNull();
  });

  it("requires a verified account when the organizer turns it on", async () => {
    const { token } = await sharedEvent({ guestsNeedAccount: true });
    expect((await post({ invite: token, name: "Ada Obi", email: "ada@guest.test" })).status).toBe(401);
    signedIn = await makeUser({ verified: false });
    expect((await post({ invite: token })).status).toBe(401);
    signedIn = await verifiedUser();
    expect((await post({ invite: token })).status).toBe(200);
  });
});

describe("my online events", () => {
  it("shows registrations made without logging in only once the account's email is verified", async () => {
    const { token } = await sharedEvent();
    const user = await makeUser({ verified: false });
    await post({ invite: token, name: "Ada", email: user.email.toUpperCase() });
    expect(await accountGuestEvents(user)).toHaveLength(0); // anyone could sign up with this email
    const events = await accountGuestEvents({ ...user, emailVerifiedAt: new Date() });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ title: "Strategy Day", cancelled: false, ended: false });
  });

  it("lists them in the tickets API the app uses, with the guest page address", async () => {
    const { token } = await sharedEvent();
    signedIn = await verifiedUser();
    await post({ invite: token });
    const body = await (await myTickets()).json();
    expect(body.tickets).toEqual([]);
    expect(body.guestEvents).toHaveLength(1);
    expect(body.guestEvents[0].guestUrl).toMatch(/\/guest\/[A-Za-z0-9_-]{43}$/);
  });
});

describe("find my events by email", () => {
  it("sends one email listing every upcoming event, and nothing for an unknown email", async () => {
    const a = await sharedEvent({ title: "Strategy Day" });
    const b = await sharedEvent({ title: "Team Retreat" });
    await post({ invite: a.token, name: "Ada", email: "ada@guest.test" });
    await post({ invite: b.token, name: "Ada", email: "ada@guest.test" });
    await new Promise((r) => setTimeout(r, 50)); // let the registration emails go first
    requests.length = 0;

    await vi.waitFor(async () => expect(await prisma.guestEmail.count({ where: { status: "SENT" } })).toBe(2));
    requests.length = 0;
    expect(await sendGuestLinks("ADA@guest.test")).toBe(2);
    expect(requests).toHaveLength(1);
    const [email] = requests[0];
    expect(email.subject).toBe("Your Look4Event guest links");
    expect(email.to).toEqual(["ada@guest.test"]);
    expect(email.text).toContain("Strategy Day");
    expect(email.text).toContain("Team Retreat");
    expect(email.text.match(/\/guest\/[A-Za-z0-9_-]{43}/g)).toHaveLength(2);

    requests.length = 0;
    expect(await sendGuestLinks("nobody@guest.test")).toBe(0);
    expect(requests).toHaveLength(0);
  });
});
