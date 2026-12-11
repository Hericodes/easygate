import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { clear, enforce, hit, RateLimitError } from "@/lib/rate-limit";
import { resetDb } from "./helpers";

beforeEach(resetDb);

describe("rate limiting", () => {
  it("allows up to the limit, then blocks", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await hit("login:a@test", 3, 900));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3].retryAfterSeconds).toBeGreaterThan(800);
  });

  it("counts each key separately", async () => {
    for (let i = 0; i < 3; i++) await hit("login:a@test", 3, 900);
    expect((await hit("login:b@test", 3, 900)).allowed).toBe(true);
  });

  it("starts a new window once the old one ends", async () => {
    for (let i = 0; i < 4; i++) await hit("k", 3, 900);
    await prisma.rateLimit.update({ where: { key: "k" }, data: { resetAt: new Date(Date.now() - 1000) } });
    expect(await hit("k", 3, 900)).toMatchObject({ allowed: true, count: 1 });
  });

  it("forgets a key when cleared (e.g. after a successful login)", async () => {
    for (let i = 0; i < 4; i++) await hit("k", 3, 900);
    await clear("k");
    expect((await hit("k", 3, 900)).allowed).toBe(true);
  });

  it("enforce() throws a RateLimitError past the limit", async () => {
    await enforce("e", 1, 60);
    await expect(enforce("e", 1, 60)).rejects.toBeInstanceOf(RateLimitError);
  });
});
