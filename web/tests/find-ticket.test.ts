import crypto from "crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder } from "@/lib/tickets";
import { makeEvent, makeUser, resetDb } from "./helpers";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "7.7.7.7" }), cookies: async () => ({ get: () => undefined }) }));

// Emails, simulated: the code is read from the email "sent".
const emails: { to: string[]; subject: string; text: string }[] = [];
vi.stubGlobal(
  "fetch",
  vi.fn(async (_url: string, init?: RequestInit) => {
    emails.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "ok" });
  }),
);

const { POST: findTicket } = await import("@/app/api/events/[slug]/find-ticket/route");
const { findForAccount } = await import("@/lib/find-ticket");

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
  emails.length = 0;
});

const call = (slug: string, body: unknown) =>
  findTicket(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ slug }) });

/** A free public event and a buyer holding 2 tickets for it. */
async function holder() {
  const { event, ticketType } = await makeEvent({ priceKobo: 0, quantity: 20, maxPerUser: 5 });
  const buyer = await makeUser();
  await createOrder({ user: buyer, ticketTypeId: ticketType.id, quantity: 2 });
  expect(await prisma.ticket.count({ where: { eventId: event.id } })).toBe(2);
  return { event, buyer };
}

async function codeFromEmail(to: string) {
  await vi.waitFor(() => expect(emails.some((e) => e.to[0] === to)).toBe(true));
  const email = emails.filter((e) => e.to[0] === to).at(-1)!;
  return email.subject.match(/^(\d{6}) /)![1];
}

describe("find my ticket", () => {
  it("emails a code to a ticket holder, and the right code shows their tickets with QR codes, once", async () => {
    const { event, buyer } = await holder();
    const res = await call(event.slug, { action: "send", email: buyer.email.toUpperCase() });
    expect(await res.json()).toEqual({ sent: true });
    const code = await codeFromEmail(buyer.email);

    const wrong = code === "000000" ? "111111" : "000000";
    expect((await call(event.slug, { action: "verify", email: buyer.email, code: wrong })).status).toBe(400);

    const ok = await call(event.slug, { action: "verify", email: buyer.email, code: ` ${code.slice(0, 3)} ${code.slice(3)} ` });
    expect(ok.status).toBe(200);
    const found = await ok.json();
    expect(found.tickets).toHaveLength(2);
    expect(found.tickets[0]).toMatchObject({ status: "valid" });
    expect(found.tickets[0].qr).toMatch(/^data:image\/png;base64,/);
    expect(found.guestPath).toBeNull();

    // Works once only.
    expect((await call(event.slug, { action: "verify", email: buyer.email, code })).status).toBe(400);
  });

  it("answers the same for an email with no tickets, and emails it a 'no ticket found' note without a code", async () => {
    const { event } = await holder();
    const nobody = `nobody-${rid()}@x.test`;
    const res = await call(event.slug, { action: "send", email: nobody });
    expect(await res.json()).toEqual({ sent: true });
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: [nobody], subject: `No ticket found: ${event.title}` });
    expect(emails[0].text).not.toMatch(/\b\d{6}\b/);
    expect((await call(event.slug, { action: "verify", email: nobody, code: "123456" })).status).toBe(400);
  });

  it("says so on screen when the email can't be sent", async () => {
    const { event, buyer } = await holder();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ message: "Daily limit reached" }, { status: 429 }));
    const res = await call(event.slug, { action: "send", email: buyer.email });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/couldn't send the email/);
  });

  it("stops a code working after 5 wrong tries, even if the right one comes next", async () => {
    const { event, buyer } = await holder();
    await call(event.slug, { action: "send", email: buyer.email });
    const code = await codeFromEmail(buyer.email);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await call(event.slug, { action: "verify", email: buyer.email, code: wrong });
    const res = await call(event.slug, { action: "verify", email: buyer.email, code });
    expect(res.status).toBe(400);
  });

  it("shows a code-only event's guest page, and isn't available for private events", async () => {
    const { event } = await makeEvent({ priceKobo: 0 });
    await prisma.event.update({ where: { id: event.id }, data: { access: "CODE", venue: "Online" } });
    const reg = await prisma.registration.create({
      data: { name: "Ada", email: "ada@guest.test", tokenHash: rid() + rid(), eventId: event.id, ticketTypeId: (await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } })).id },
    });
    await call(event.slug, { action: "send", email: "ada@guest.test" });
    const code = await codeFromEmail("ada@guest.test");
    const found = await (await call(event.slug, { action: "verify", email: "ada@guest.test", code })).json();
    expect(found.tickets).toEqual([]);
    expect(found.guestPath).toMatch(/^\/guest\/[A-Za-z0-9_-]{43}$/);
    expect(reg.id).toBeTruthy();

    await prisma.event.update({ where: { id: event.id }, data: { access: "PRIVATE" } });
    expect((await call(event.slug, { action: "send", email: "ada@guest.test" })).status).toBe(404);
  });

  it("shows a logged-in user what they have; email matches only count once the email is verified", async () => {
    const { event, buyer } = await holder();
    expect((await findForAccount(event.id, buyer)).tickets).toHaveLength(2);
    expect((await findForAccount(event.id, await makeUser())).tickets).toHaveLength(0);

    const { event: online } = await makeEvent({ priceKobo: 0 });
    await prisma.event.update({ where: { id: online.id }, data: { access: "CODE" } });
    const someone = await makeUser({ verified: false });
    await prisma.registration.create({
      data: { name: "X", email: someone.email, tokenHash: rid() + rid(), eventId: online.id, ticketTypeId: (await prisma.ticketType.findFirstOrThrow({ where: { eventId: online.id } })).id },
    });
    expect((await findForAccount(online.id, someone)).guestPath).toBeNull();
    expect((await findForAccount(online.id, { ...someone, emailVerifiedAt: new Date() })).guestPath).toBeTruthy();
  });
});
