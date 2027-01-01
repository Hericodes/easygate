import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: async () => signedIn,
}));
const { GET: organizerPage } = await import("@/app/api/organizers/[id]/route");
const { GET: orders } = await import("@/app/api/orders/route");

const open = async (id: string) => organizerPage(new Request("http://x"), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});

describe("an organizer's page in the app", () => {
  it("opens without an account and shows nothing private", async () => {
    const { event, organizer } = await makeEvent();
    const { id: _a, ...copy } = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    await prisma.event.create({ data: { ...copy, slug: "secret", title: "Secret", access: "PRIVATE" } });
    await prisma.event.create({ data: { ...copy, slug: "coded", title: "Coded", access: "CODE" } });
    const res = await open(organizer.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.events.map((e: { slug: string }) => e.slug)).toEqual([event.slug]);
    expect(body).toMatchObject({ following: false, organizer: { id: organizer.id, name: organizer.name, verified: true, followers: 0 } });
    const text = JSON.stringify(body);
    expect(text).not.toContain(organizer.email);
    expect(text).not.toContain("Secret");
  });

  it("says whether you follow them", async () => {
    const { organizer } = await makeEvent();
    signedIn = await makeUser();
    await prisma.follow.create({ data: { followerId: signedIn.id, organizerId: organizer.id } });
    expect(await (await open(organizer.id)).json()).toMatchObject({ following: true });
  });

  it("isn't there for people who don't host", async () => {
    expect((await open((await makeUser()).id)).status).toBe(404);
  });
});

it("order history says which orders can be refunded", async () => {
  const { event, ticketType } = await makeEvent({ priceKobo: 200_000 });
  signedIn = await makeUser();
  const { order } = await createOrder({ user: signedIn, ticketTypeId: ticketType.id, quantity: 1 });
  await fulfillOrder(order.reference, order.amountKobo);
  const canAsk = async () => (await (await orders()).json()).orders[0].canAskForRefund;
  expect(await canAsk()).toBe(false);
  await prisma.event.update({ where: { id: event.id }, data: { majorChangeAt: new Date(Date.now() + 1000) } });
  expect(await canAsk()).toBe(true);
});
