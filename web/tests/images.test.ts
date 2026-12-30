import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { makeUser, resetDb } from "./helpers";

// Blob storage that refuses public pictures, like a private store would.
const put = vi.fn();
vi.mock("@vercel/blob", () => ({ put: (...a: unknown[]) => put(...a), del: vi.fn() }));

const { saveImage, imageIdFromUrl } = await import("@/lib/images");
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

describe("saving pictures", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.BLOB_READ_WRITE_TOKEN = "test-token";
    put.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  it("stores the picture in Blob when Blob works", async () => {
    put.mockResolvedValue({ url: "https://blob.example/flyers/x.jpeg" });
    const user = await makeUser();
    const url = await saveImage(user.id, "FLYER", jpeg, "image/jpeg");
    const row = await prisma.image.findUniqueOrThrow({ where: { id: imageIdFromUrl(url)! } });
    expect(row.blobUrl).toBe("https://blob.example/flyers/x.jpeg");
    expect(row.data).toBeNull();
  });

  it("still saves the picture (in the database) when Blob refuses it", async () => {
    put.mockRejectedValue(new Error("Cannot use public access on a private store"));
    const user = await makeUser();
    const url = await saveImage(user.id, "FLYER", jpeg, "image/jpeg");
    const row = await prisma.image.findUniqueOrThrow({ where: { id: imageIdFromUrl(url)! } });
    expect(row.blobUrl).toBeNull();
    expect(Buffer.from(row.data!)).toEqual(Buffer.from(jpeg));
  });
});
