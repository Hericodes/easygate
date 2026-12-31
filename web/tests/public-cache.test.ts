import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { decode, encode, publicCached, publicCacheStats } from "@/lib/public-cache";
import { cachedEventPage, cachedUpcomingEvents } from "@/lib/events";
import { makeEvent, makeUser, resetDb } from "./helpers";

/** Runs `fn` and says whether it threw the saved public copies away. */
async function invalidates(fn: () => Promise<unknown>) {
  const before = publicCacheStats.invalidations;
  await fn();
  return publicCacheStats.invalidations > before;
}

describe("saved copies keep their shape", () => {
  it("keeps dates as dates, at any depth", () => {
    const at = new Date("2027-01-05T18:30:00.000Z");
    const back = decode<{ at: Date; list: { when: Date | null; n: number }[]; text: string }>(
      encode({ at, list: [{ when: at, n: 2 }, { when: null, n: 3 }], text: "hi" }),
    );
    expect(back.at).toBeInstanceOf(Date);
    expect(back.at.getTime()).toBe(at.getTime());
    expect(back.list[0].when).toBeInstanceOf(Date);
    expect(back.list[1].when).toBeNull();
    expect(back.text).toBe("hi");
  });

  it("works outside Next by asking the database directly", async () => {
    const double = publicCached(async (n: number) => ({ n: n * 2, at: new Date(0) }), "test-double");
    await expect(double(4)).resolves.toEqual({ n: 8, at: new Date(0) });
  });

  it("serves the same data as the database", async () => {
    await resetDb();
    const { event } = await makeEvent();
    const page = await cachedEventPage(event.slug);
    expect(page?.id).toBe(event.id);
    expect(page?.startsAt).toBeInstanceOf(Date);
    const { events } = await cachedUpcomingEvents({});
    expect(events.map((e) => e.id)).toEqual([event.id]);
  });
});

describe("saved copies are thrown away when public data changes", () => {
  beforeEach(resetDb);

  it("on event and ticket type edits", async () => {
    const { event, ticketType } = await makeEvent();
    expect(await invalidates(() => prisma.event.update({ where: { id: event.id }, data: { title: "New name" } }))).toBe(true);
    expect(await invalidates(() => prisma.ticketType.update({ where: { id: ticketType.id }, data: { quantity: 20 } }))).toBe(true);
  });

  it("on writes inside a transaction", async () => {
    const { event } = await makeEvent();
    expect(
      await invalidates(() => prisma.$transaction(async (tx) => tx.event.update({ where: { id: event.id }, data: { title: "Again" } }))),
    ).toBe(true);
  });

  it("on raw SQL that changes seats (ticket sales and holds)", async () => {
    const { ticketType } = await makeEvent();
    expect(await invalidates(() => prisma.$executeRaw`UPDATE "TicketType" SET "sold" = "sold" + 1 WHERE "id" = ${ticketType.id}`)).toBe(true);
  });

  it("on follows and organiser profile changes", async () => {
    const { organizer } = await makeEvent();
    const fan = await makeUser();
    expect(await invalidates(() => prisma.follow.create({ data: { followerId: fan.id, organizerId: organizer.id } }))).toBe(true);
    expect(await invalidates(() => prisma.user.update({ where: { id: organizer.id }, data: { bio: "Hi" } }))).toBe(true);
  });

  it("but not on reads, unrelated writes, locks, or writes that matched nothing", async () => {
    const { event, ticketType } = await makeEvent();
    const fan = await makeUser();
    expect(await invalidates(() => prisma.event.findMany())).toBe(false);
    expect(await invalidates(() => prisma.savedEvent.create({ data: { userId: fan.id, eventId: event.id } }))).toBe(false);
    expect(await invalidates(() => prisma.$executeRaw`SELECT pg_advisory_lock(hashtext(${"x"}))`)).toBe(false);
    await prisma.$executeRaw`SELECT pg_advisory_unlock(hashtext(${"x"}))`;
    expect(await invalidates(() => prisma.event.updateMany({ where: { id: "nope" }, data: { title: "x" } }))).toBe(false);
    expect(await invalidates(() => prisma.$executeRaw`UPDATE "TicketType" SET "sold" = 0 WHERE "id" = ${"nope"}`)).toBe(false);
    expect(ticketType.id).toBeTruthy();
  });
});
