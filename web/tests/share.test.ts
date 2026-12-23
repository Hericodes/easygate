import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { shareCaption, shareDescription } from "@/lib/event-share";
import { GET as flyer } from "@/app/api/events/[slug]/flyer/route";
import { makeEvent, resetDb } from "./helpers";

const event = {
  title: "Matric  Night Party ",
  venue: "Club Utopia, Arcadia by Paradise, Konigba Rd AGO IWOYE.",
  startsAt: new Date("2027-01-07T20:00:00Z"), // 9:00 pm in Lagos
  ticketTypes: [{ priceKobo: 300_000 }, { priceKobo: 200_000 }],
};

describe("share texts", () => {
  it("link preview: when, where and price on one tidy line", () => {
    const text = shareDescription(event);
    expect(text).toMatch(/^Thu, 7 Jan · 9:00\s?pm · Club Utopia, Arcadia by Paradise, Konigba Rd AGO IWOYE · Tickets from ₦/);
    expect(text).not.toMatch(/\.\./);
  });

  it("flyer caption: the title in bold, then one fact per line", () => {
    const lines = shareCaption(event).split("\n");
    expect(lines[0]).toBe("*Matric Night Party*");
    expect(lines[1]).toMatch(/^🗓 Thu, 7 Jan · 9:00\s?pm$/);
    expect(lines[2]).toBe("📍 Club Utopia, Arcadia by Paradise, Konigba Rd AGO IWOYE");
    expect(lines[3]).toMatch(/^🎟 Tickets from ₦/);
  });

  it("free events say so", () => {
    expect(shareCaption({ ...event, ticketTypes: [{ priceKobo: 0 }] })).toContain("🎟 Free entry");
  });
});

describe("flyer for the Share button", () => {
  beforeEach(resetDb);

  const get = (slug: string) => flyer(new Request(`http://localhost/api/events/${slug}/flyer`), { params: Promise.resolve({ slug }) });

  async function eventWithFlyer() {
    const { event, organizer } = await makeEvent();
    const webp = await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#7b2ff7" } }).webp().toBuffer();
    const image = await prisma.image.create({ data: { kind: "FLYER", mimeType: "image/webp", size: webp.length, data: webp, uploaderId: organizer.id } });
    await prisma.event.update({ where: { id: event.id }, data: { imageUrl: `/api/images/${image.id}` } });
    return event;
  }

  it("sends an uploaded WebP flyer as a JPEG photo, the same size", async () => {
    const event = await eventWithFlyer();
    const res = await get(event.slug);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.format).toBe("jpeg");
    expect([meta.width, meta.height]).toEqual([800, 1000]);
  });

  it("only for events anyone can see, and only when there's a flyer", async () => {
    const pending = await eventWithFlyer();
    await prisma.event.update({ where: { id: pending.id }, data: { status: "PENDING" } });
    expect((await get(pending.slug)).status).toBe(404);
    const { event: noFlyer } = await makeEvent();
    expect((await get(noFlyer.slug)).status).toBe(404);
    expect((await get("no-such-event")).status).toBe(404);
  });
});
