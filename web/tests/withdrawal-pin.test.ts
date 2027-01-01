import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { createOrder, fulfillOrder } from "@/lib/tickets";
import type { SessionUser } from "@/lib/auth";
import { makeEvent, makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));
const sent: { to: string; subject: string }[] = [];
let emailWorks = true;
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(async (m: { to: string; subject: string }) => {
    if (emailWorks) sent.push(m);
    return emailWorks;
  }),
}));
vi.mock("@/lib/banks", () => ({
  listBanks: vi.fn(async () => [{ name: "GTBank", code: "058" }]),
  resolveAccount: vi.fn(async () => "TEST ORGANIZER"),
}));

const pinApi = await import("@/app/api/organizer/pin/route");
const codeApi = await import("@/app/api/organizer/pin/reset-code/route");
const withdrawApi = await import("@/app/api/organizer/withdrawals/route");
const bankApi = await import("@/app/api/organizer/payout-account/route");

const req = (method: string, body: object) => new Request("http://x/api", { method, body: JSON.stringify(body) });
const call = async (r: Promise<Response>) => {
  const res = await r;
  return { status: res.status, body: await res.json() };
};
const setPin = (body: object) => call(pinApi.PUT(req("PUT", body)));
const withdraw = (pin?: string, amountNaira = 1000) => call(withdrawApi.POST(req("POST", { amountNaira, pin })));
const saveBank = (body: object) => call(bankApi.PUT(req("PUT", { bankCode: "058", accountNumber: "0123456789", ...body })));
const row = () => prisma.withdrawalPin.findUniqueOrThrow({ where: { userId: signedIn!.id } });
const payouts = () => prisma.payout.count({ where: { organizerId: signedIn!.id } });
const codeFrom = (m?: { subject: string }) => m!.subject.match(/^\d{6}/)![0];
const resetCodes = () => sent.filter((m) => m.subject.includes("reset your withdrawal PIN"));

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
  emailWorks = true;
  // A verified organizer with N6,000 sold (so 70% can be withdrawn), a bank account, and no PIN yet.
  const { ticketType, organizer } = await makeEvent({ priceKobo: 200_000 });
  const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity: 3 });
  await fulfillOrder(order.reference, order.amountKobo);
  await prisma.payoutAccount.create({
    data: { userId: organizer.id, bankCode: "058", bankName: "GTBank", accountNumber: "9999999999", accountName: "TEST ORGANIZER" },
  });
  signedIn = organizer;
});

describe("withdrawal PIN", () => {
  it("is needed for withdrawals and for saving a bank account, but not for looking an account up", async () => {
    expect((await withdraw()).status).toBe(409);
    expect((await saveBank({})).status).toBe(409);
    expect((await call(withdrawApi.GET())).body.pin).toEqual({ set: false, needsPassword: false });

    expect((await setPin({ pin: "2580" })).status).toBe(200);
    expect((await call(withdrawApi.GET())).body.pin).toEqual({ set: true, needsPassword: false });
    expect((await withdraw()).body.error).toContain("4-digit");
    expect((await withdraw("2581")).body.error).toBe("Wrong PIN. 4 tries left.");
    expect((await saveBank({ pin: "2581" })).status).toBe(400);
    expect(await payouts()).toBe(0);
    expect((await prisma.payoutAccount.findFirstOrThrow()).accountNumber).toBe("9999999999");

    expect((await saveBank({ lookupOnly: true })).body).toEqual({ accountName: "TEST ORGANIZER" });
    expect((await saveBank({ pin: "2580" })).status).toBe(200);
    expect((await prisma.payoutAccount.findFirstOrThrow()).accountNumber).toBe("0123456789");
    expect((await withdraw("2580")).status).toBe(200);
    expect(await payouts()).toBe(1);
    expect((await row()).failedTries).toBe(0);
    expect((await row()).pinHash).not.toContain("2580");
  });

  it("is only for organizers, 4 digits, and not an easy one", async () => {
    for (const pin of ["123", "12345", "12a4", "1111", "1234", "4321", "0000"]) expect((await setPin({ pin })).status).toBe(400);
    expect(await prisma.withdrawalPin.count()).toBe(0);
    signedIn = await makeUser();
    expect((await setPin({ pin: "2580" })).status).toBe(403);
    expect((await call(codeApi.POST())).status).toBe(403);
    signedIn = null;
    expect((await setPin({ pin: "2580" })).status).toBe(403);
  });

  it("asks for the account password to create one, and limits guesses at it", async () => {
    await prisma.user.update({ where: { id: signedIn!.id }, data: { passwordHash: await bcrypt.hash("right-password", 4) } });
    expect((await setPin({ pin: "2580" })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await setPin({ pin: "2580", password: "wrong" })).status).toBe(400);
    expect((await setPin({ pin: "2580", password: "right-password" })).status).toBe(429);
    await prisma.rateLimit.deleteMany();
    expect((await setPin({ pin: "2580", password: "right-password" })).status).toBe(200);
  });

  it("can't be replaced without the old PIN", async () => {
    await setPin({ pin: "2580" });
    expect((await setPin({ pin: "1379" })).status).toBe(409);
    expect((await setPin({ pin: "1379", currentPin: "0001" })).status).toBe(400);
    expect((await setPin({ pin: "1379", currentPin: "2580" })).status).toBe(200);
    expect((await withdraw("2580")).status).toBe(400);
    expect((await withdraw("1379")).status).toBe(200);
  });

  it("locks for an hour after 5 wrong tries, even sent together, and emails once", async () => {
    await setPin({ pin: "2580" });
    sent.length = 0;
    const tries = await Promise.all(Array.from({ length: 12 }, (_, i) => withdraw(String(3000 + i))));
    expect(tries.every((t) => t.status === 400 || t.status === 429)).toBe(true);
    expect((await row()).failedTries).toBe(5);
    expect((await withdraw("2580")).status).toBe(429); // even the right PIN waits
    expect((await saveBank({ pin: "2580" })).status).toBe(429);
    expect(await payouts()).toBe(0);
    await vi.waitFor(() => expect(sent.filter((m) => m.subject.includes("locked"))).toHaveLength(1));

    await prisma.withdrawalPin.updateMany({ data: { lockedUntil: new Date(Date.now() - 1000) } });
    expect((await withdraw("2581")).body.error).toBe("Wrong PIN. 4 tries left.");
    expect((await withdraw("2580")).status).toBe(200);
  });

  it("is reset with an emailed code, which works once and lifts the lock", async () => {
    await setPin({ pin: "2580" });
    for (let i = 0; i < 5; i++) await withdraw("9990");
    const asked = await call(codeApi.POST());
    expect(asked.body.sentTo).toMatch(/^..•••@test\.local$/);
    const code = codeFrom(resetCodes()[0]);
    expect((await setPin({ pin: "1379", code: code === "000000" ? "000001" : "000000" })).status).toBe(400);
    expect((await setPin({ pin: "1111", code })).status).toBe(400); // easy PIN doesn't use the code up
    expect((await setPin({ pin: "1379", code })).status).toBe(200);
    expect((await setPin({ pin: "8642", code })).status).toBe(400);
    expect((await withdraw("1379")).status).toBe(200);
  });

  it("reset codes expire and stop after 5 wrong ones", async () => {
    await setPin({ pin: "2580" });
    await codeApi.POST();
    const first = codeFrom(resetCodes()[0]);
    await prisma.withdrawalPin.updateMany({ data: { resetExpiresAt: new Date(Date.now() - 1000) } });
    expect((await setPin({ pin: "1379", code: first })).status).toBe(400);
    await codeApi.POST();
    const second = codeFrom(resetCodes()[1]);
    const wrong = second === "000000" ? "000001" : "000000";
    await Promise.all(Array.from({ length: 8 }, () => setPin({ pin: "1379", code: wrong })));
    expect((await setPin({ pin: "1379", code: second })).status).toBe(400);
    expect((await withdraw("2580")).status).toBe(200); // the old PIN still works
  });

  it("sends the code to the email from before, until the PIN is used with a confirmed new one", async () => {
    await setPin({ pin: "2580" });
    const before = signedIn!.email;
    await prisma.user.update({ where: { id: signedIn!.id }, data: { email: "new@test.local", emailVerifiedAt: null } });
    await withdraw("2580");
    await codeApi.POST();
    expect(resetCodes().at(-1)!.to).toBe(before);
    await prisma.user.update({ where: { id: signedIn!.id }, data: { emailVerifiedAt: new Date() } });
    await codeApi.POST();
    expect(resetCodes().at(-1)!.to).toBe(before);
    await withdraw("2580");
    await codeApi.POST();
    expect(resetCodes().at(-1)!.to).toBe("new@test.local");
  });

  it("says so when the code can't be emailed", async () => {
    await setPin({ pin: "2580" });
    emailWorks = false;
    expect((await call(codeApi.POST())).status).toBe(502);
  });
});
