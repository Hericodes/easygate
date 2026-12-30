import crypto from "crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { makeUser, resetDb } from "./helpers";

// Private storage, simulated: what's "uploaded" is whatever this map holds.
const stored = new Map<string, Uint8Array>();
const deleted: string[] = [];
vi.mock("@vercel/blob", () => ({
  head: vi.fn(async (path: string) => {
    const b = stored.get(path);
    if (!b) throw new Error("not found");
    return { size: b.length, pathname: path };
  }),
  get: vi.fn(async (path: string) => {
    const b = stored.get(path);
    if (!b) return null;
    return { statusCode: 200, stream: new Blob([b.slice(0, 32)]).stream(), headers: new Headers(), blob: {} };
  }),
  del: vi.fn(async (path: string) => {
    deleted.push(path);
    stored.delete(path);
  }),
  issueSignedToken: vi.fn(async () => ({ delegationToken: "d", clientSigningToken: "c", validUntil: Date.now() + 300e3 })),
  presignUrl: vi.fn(async (_t: unknown, o: { pathname: string; validUntil: number }) => ({ presignedUrl: `https://blob.example/${o.pathname}?until=${o.validUntil}` })),
}));

const { addMaterial, guestMaterials, isReleased, removeMaterial, reorderMaterials, organizerMaterials, sniffFamily } = await import("@/lib/materials");
const { registerWithInvite } = await import("@/lib/guests");
const { changeSharedLink, removeGuest } = await import("@/lib/event-access");
const { guestToken } = await import("@/lib/guest-tokens");
const { GET: download } = await import("@/app/guest/[token]/files/[mid]/route");

const PDF = new TextEncoder().encode("%PDF-1.7 rest of the file");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const rid = () => crypto.randomBytes(4).toString("hex");

beforeAll(() => {
  process.env.BLOB_PRIVATE_READ_WRITE_TOKEN = "test-token";
});
afterAll(() => {
  delete process.env.BLOB_PRIVATE_READ_WRITE_TOKEN;
});
beforeEach(async () => {
  await resetDb();
  stored.clear();
  deleted.length = 0;
});

async function onlineEvent(over: { endsInPast?: boolean } = {}) {
  const organizer = await makeUser({ role: "ORGANIZER" });
  const start = over.endsInPast ? Date.now() - 5 * 3600e3 : Date.now() + 2 * 864e5;
  return prisma.event.create({
    data: {
      slug: `m-${rid()}`,
      title: "Workshop",
      description: "Online workshop",
      category: "CONFERENCE",
      campus: "OOU",
      venue: "Online",
      startsAt: new Date(start),
      endsAt: new Date(start + 2 * 3600e3),
      status: "APPROVED",
      access: "PRIVATE",
      linkMode: "SHARED",
      maxPerUser: 1,
      organizerId: organizer.id,
      ticketTypes: { create: { name: "Guest", priceKobo: 0, quantity: 50 } },
    },
  });
}

/** Registers a guest and returns their guest-page token. */
async function guestOf(eventId: string) {
  await changeSharedLink(eventId, "create");
  const invite = await prisma.eventInvite.findFirstOrThrow({ where: { eventId, kind: "SHARED", status: "ACTIVE" } });
  const r = await registerWithInvite(guestToken("invite", invite.id), { name: "Ada Obi", email: `${rid()}@guest.test`, visitor: "1.1.1.1" });
  if (r.kind !== "registered") throw new Error("expected a registration");
  return { token: r.guestPath.split("/").pop()!, registrationId: r.registrationId };
}

const upload = (eventId: string, name: string, bytes: Uint8Array) => {
  const path = `materials/${eventId}/${name.replace(/(\.[a-z]+)$/, `-${rid()}$1`)}`;
  stored.set(path, bytes);
  return path;
};

const fetchFile = (token: string, mid: string) => download(new Request("http://x"), { params: Promise.resolve({ token, mid }) });

describe("file checks", () => {
  it("knows file types by their first bytes", () => {
    expect(sniffFamily(PDF)).toBe("pdf");
    expect(sniffFamily(PNG)).toBe("png");
    expect(sniffFamily(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe("zip");
    expect(sniffFamily(new TextEncoder().encode("<html>"))).toBeNull();
  });

  it("saves a real PDF with its size", async () => {
    const event = await onlineEvent();
    const path = upload(event.id, "slides.pdf", PDF);
    const m = await addMaterial(event.id, { kind: "FILE", title: "Slides", filePath: path, fileName: "Slides.pdf", release: "NOW" });
    expect(m).toMatchObject({ fileType: "application/pdf", fileSize: PDF.length, filePath: path });
  });

  it("refuses and deletes a file whose bytes don't match its name, a disallowed type, or one that's too big", async () => {
    const event = await onlineEvent();
    const fake = upload(event.id, "slides.pdf", PNG);
    await expect(addMaterial(event.id, { kind: "FILE", title: "x", filePath: fake, fileName: "slides.pdf", release: "NOW" })).rejects.toThrow(/isn't really a PDF/);
    expect(deleted).toContain(fake);

    const exe = upload(event.id, "tool.exe", new Uint8Array([0x4d, 0x5a]));
    await expect(addMaterial(event.id, { kind: "FILE", title: "x", filePath: exe, fileName: "tool.exe", release: "NOW" })).rejects.toThrow(/isn't allowed/);

    process.env.MATERIAL_MAX_MB = "1";
    const big = upload(event.id, "big.pdf", new Uint8Array([...PDF, ...new Uint8Array(1024 * 1024)]));
    await expect(addMaterial(event.id, { kind: "FILE", title: "x", filePath: big, fileName: "big.pdf", release: "NOW" })).rejects.toThrow(/up to 1 MB/);
    delete process.env.MATERIAL_MAX_MB;
    expect(await prisma.eventMaterial.count()).toBe(0);
  });

  it("only accepts files from the event's own folder", async () => {
    const event = await onlineEvent();
    const other = await onlineEvent();
    const path = upload(other.id, "slides.pdf", PDF);
    await expect(addMaterial(event.id, { kind: "FILE", title: "x", filePath: path, fileName: "slides.pdf", release: "NOW" })).rejects.toThrow(/Upload the file again/);
  });

  it("deletes the stored file when the item is removed", async () => {
    const event = await onlineEvent();
    const path = upload(event.id, "slides.pdf", PDF);
    const m = await addMaterial(event.id, { kind: "FILE", title: "Slides", filePath: path, fileName: "slides.pdf", release: "NOW" });
    await removeMaterial(event.id, m.id);
    expect(deleted).toContain(path);
  });
});

describe("release", () => {
  it("hides the contents of anything not released yet", async () => {
    const event = await onlineEvent();
    await addMaterial(event.id, { kind: "NOTE", title: "Dress code", text: "Smart casual", release: "NOW" });
    await addMaterial(event.id, { kind: "LINK", title: "Feedback form", url: "https://forms.example/x", release: "AFTER_END" });
    await addMaterial(event.id, { kind: "LINK", title: "Workbook", url: "https://docs.example/w", release: "AT", releaseAt: new Date(Date.now() + 3600e3) });
    const items = await guestMaterials(event);
    expect(items.map((i) => [i.title, i.released])).toEqual([
      ["Dress code", true],
      ["Feedback form", false],
      ["Workbook", false],
    ]);
    expect(items[0].text).toBe("Smart casual");
    expect(JSON.stringify(items)).not.toContain("forms.example");
    expect(JSON.stringify(items)).not.toContain("docs.example");
    expect(items[1].opens).toBe("Available after the event");
    expect(items[2].opens).toMatch(/^Available /);
  });

  it("opens AT items at their time and AFTER_END items once the event is over", async () => {
    const live = { startsAt: new Date(Date.now() + 3600e3), endsAt: new Date(Date.now() + 7200e3) };
    const over = { startsAt: new Date(Date.now() - 7200e3), endsAt: new Date(Date.now() - 3600e3) };
    expect(isReleased({ release: "AT", releaseAt: new Date(Date.now() - 1000) }, live)).toBe(true);
    expect(isReleased({ release: "AT", releaseAt: new Date(Date.now() + 1000) }, live)).toBe(false);
    expect(isReleased({ release: "AFTER_END", releaseAt: null }, live)).toBe(false);
    expect(isReleased({ release: "AFTER_END", releaseAt: null }, over)).toBe(true);
  });

  it("keeps the organizer's order", async () => {
    const event = await onlineEvent();
    const a = await addMaterial(event.id, { kind: "NOTE", title: "A", text: "a", release: "NOW" });
    const b = await addMaterial(event.id, { kind: "NOTE", title: "B", text: "b", release: "NOW" });
    await reorderMaterials(event.id, [b.id, a.id]);
    expect((await organizerMaterials(event)).map((m) => m.title)).toEqual(["B", "A"]);
  });

  it("checks links and instructions", async () => {
    const event = await onlineEvent();
    await expect(addMaterial(event.id, { kind: "LINK", title: "x", url: "javascript:alert(1)", release: "NOW" })).rejects.toThrow(/full link/);
    await expect(addMaterial(event.id, { kind: "NOTE", title: "x", text: "  ", release: "NOW" })).rejects.toThrow(/instructions/);
    await expect(addMaterial(event.id, { kind: "NOTE", title: "x", text: "y", release: "AT" })).rejects.toThrow(/Choose when/);
  });
});

describe("guest downloads", () => {
  it("checks access on every download, then sends a link that expires in minutes", async () => {
    const event = await onlineEvent();
    const { token, registrationId } = await guestOf(event.id);
    const path = upload(event.id, "slides.pdf", PDF);
    const m = await addMaterial(event.id, { kind: "FILE", title: "Slides", filePath: path, fileName: "slides.pdf", release: "NOW" });

    const res = await fetchFile(token, m.id);
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get("location")!);
    expect(location.pathname).toBe(`/${path}`);
    const until = Number(location.searchParams.get("until"));
    expect(until - Date.now()).toBeLessThanOrEqual(5 * 60e3);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");

    // Removed guests lose access at once.
    await removeGuest(event.id, registrationId);
    expect((await fetchFile(token, m.id)).status).toBe(404);
  });

  it("won't hand out unreleased files, another event's files or anything to a wrong link", async () => {
    const event = await onlineEvent();
    const { token } = await guestOf(event.id);
    const later = await addMaterial(event.id, {
      kind: "FILE",
      title: "Answers",
      filePath: upload(event.id, "answers.pdf", PDF),
      fileName: "answers.pdf",
      release: "AFTER_END",
    });
    expect((await fetchFile(token, later.id)).status).toBe(404);

    const other = await onlineEvent();
    const theirs = await addMaterial(other.id, { kind: "FILE", title: "Theirs", filePath: upload(other.id, "t.pdf", PDF), fileName: "t.pdf", release: "NOW" });
    expect((await fetchFile(token, theirs.id)).status).toBe(404);
    expect((await fetchFile("x".repeat(43), theirs.id)).status).toBe(404);
  });

  it("releases after-the-event files once it's over", async () => {
    const event = await onlineEvent({ endsInPast: true });
    // Registered before it ended.
    const reg = await prisma.registration.create({
      data: {
        id: "g" + rid() + rid(),
        tokenHash: "",
        name: "Ada",
        email: `${rid()}@guest.test`,
        eventId: event.id,
        ticketTypeId: (await prisma.ticketType.findFirstOrThrow({ where: { eventId: event.id } })).id,
      },
    });
    const { tokenHashFor } = await import("@/lib/guest-tokens");
    await prisma.registration.update({ where: { id: reg.id }, data: { tokenHash: tokenHashFor("guest", reg.id) } });
    const m = await addMaterial(event.id, { kind: "FILE", title: "Recording notes", filePath: upload(event.id, "n.pdf", PDF), fileName: "n.pdf", release: "AFTER_END" });
    expect((await fetchFile(guestToken("guest", reg.id), m.id)).status).toBe(303);
  });
});
