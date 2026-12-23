import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { isVerifiedOrganizer, publishesWithoutReview } from "@/lib/auth";
import { confirmActivation, startActivation } from "@/lib/activation";
import { setOrganizerVerified } from "@/lib/organizer-verification";
import { settleWithdrawal } from "@/lib/withdrawals";
import { makeUser, resetDb } from "./helpers";

// Routes read the signed-in user from the session; here each test says who that is.
let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));

const { POST: startHosting } = await import("@/app/api/organizer-applications/route");
const { POST: createEvent } = await import("@/app/api/events/route");
const { POST: verifyRoute } = await import("@/app/api/admin/organizers/[id]/route");
const { POST: getVerified } = await import("@/app/api/organizer/verification/route");

const json = (body: unknown) => new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const details = { orgName: "OOU Drama Club", phone: "0803 123 4567", eventTypes: "Plays and open mics" };
const week = 7 * 24 * 3600e3;
const eventBody = (priceNaira: number) => ({
  title: "Open Mic Night",
  description: "Poetry, comedy and music on the main stage.",
  category: "PARTY",
  venue: "Main Hall",
  startsAt: new Date(Date.now() + week).toISOString(),
  endsAt: new Date(Date.now() + week + 3 * 3600e3).toISOString(),
  ticketTypes: [{ name: "Regular", priceNaira, quantity: 50 }],
});
const fresh = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await resetDb();
  signedIn = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("open hosting", () => {
  it("anyone with a confirmed email starts hosting at once, not yet verified", async () => {
    signedIn = await makeUser();
    const res = await startHosting(json(details));
    expect(res.status).toBe(200);
    const user = await fresh(signedIn.id);
    expect(user.role).toBe("ORGANIZER");
    expect(user.organizerVerifiedAt).toBeNull();
    const app = await prisma.organizerApplication.findFirstOrThrow({ where: { userId: user.id } });
    expect(app).toMatchObject({ status: "APPROVED", orgName: "OOU Drama Club" });
    expect(await prisma.auditLog.findFirst({ where: { action: "ORGANIZER_STARTED", targetId: app.id } })).not.toBeNull();
  });

  it("needs a confirmed email (when emails are on), and only once", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_not_used");
    signedIn = await makeUser({ verified: false });
    expect((await startHosting(json(details))).status).toBe(403);
    expect((await fresh(signedIn.id)).role).toBe("STUDENT");

    signedIn = await makeUser({ role: "ORGANIZER" });
    expect((await startHosting(json(details))).status).toBe(400);
  });

  it("an application from before open hosting becomes the hosting details (no duplicate)", async () => {
    signedIn = await makeUser();
    await prisma.organizerApplication.create({ data: { ...details, orgName: "Old name", userId: signedIn.id } });
    expect((await startHosting(json(details))).status).toBe(200);
    const apps = await prisma.organizerApplication.findMany({ where: { userId: signedIn.id } });
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ status: "APPROVED", orgName: "OOU Drama Club" });
  });
});

describe("who needs review", () => {
  it("an unverified organizer's event waits for an admin", async () => {
    signedIn = await makeUser({ role: "ORGANIZER", organizerVerified: false });
    const res = await createEvent(json(eventBody(1500)));
    const { event } = await res.json();
    expect(res.status).toBe(200);
    expect(event.status).toBe("PENDING");
    expect(event.reviewedAt).toBeNull();
  });

  it("a verified organizer's event goes live at once", async () => {
    signedIn = await makeUser({ role: "ORGANIZER" });
    const { event } = await (await createEvent(json(eventBody(1500)))).json();
    expect(event.status).toBe("APPROVED");
    expect(event.reviewedAt).not.toBeNull();
    const log = await prisma.auditLog.findFirst({ where: { action: "EVENT_PUBLISHED", targetId: event.id } });
    expect(log?.summary).toContain("verified organizer");
  });

  it("free events always pay the N500 fee first, verified or not; then verified ones go live, others to review", async () => {
    for (const [verified, after] of [
      [true, "APPROVED"],
      [false, "PENDING"],
    ] as const) {
      signedIn = await makeUser({ role: "ORGANIZER", organizerVerified: verified });
      const { event, needsActivation } = await (await createEvent(json(eventBody(0)))).json();
      expect(needsActivation).toBe(true);
      expect(event.status).toBe("UNPAID");
      const activation = await startActivation({ id: event.id, status: event.status, cancelledAt: null }, signedIn.id);
      expect((await confirmActivation(activation.reference, activation.amountKobo)).ok).toBe(true);
      expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe(after);
    }
  });

  it("admins still publish without review or fee; students can't create events", async () => {
    signedIn = await makeUser({ role: "ADMIN" });
    const { event } = await (await createEvent(json(eventBody(0)))).json();
    expect(event.status).toBe("APPROVED");
    signedIn = await makeUser();
    expect((await createEvent(json(eventBody(1500)))).status).toBe(403);
  });
});

describe("verifying organizers", () => {
  it("an admin verifies (and can undo); only organizers can be verified; only admins can do it", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const organizer = await makeUser({ role: "ORGANIZER", organizerVerified: false });
    const verify = (id: string, verified: boolean) => verifyRoute(json({ verified }), { params: Promise.resolve({ id }) });

    signedIn = organizer;
    expect((await verify(organizer.id, true)).status).toBe(403);

    signedIn = admin;
    expect((await verify(organizer.id, true)).status).toBe(200);
    const verified = await fresh(organizer.id);
    expect(isVerifiedOrganizer(verified)).toBe(true);
    expect(publishesWithoutReview(verified)).toBe(true);
    expect(await prisma.auditLog.findFirst({ where: { action: "ORGANIZER_VERIFIED", targetId: organizer.id } })).not.toBeNull();

    expect((await verify(organizer.id, false)).status).toBe(200);
    expect(isVerifiedOrganizer(await fresh(organizer.id))).toBe(false);

    const student = await makeUser();
    expect((await verify(student.id, true)).status).toBe(400);
  });

  it("nobody is paid before they're verified", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const organizer = await makeUser({ role: "ORGANIZER", organizerVerified: false });
    const payout = await prisma.payout.create({
      data: { organizerId: organizer.id, amountKobo: 500_000, kind: "WITHDRAWAL", status: "PENDING", transferReference: `t-${crypto.randomUUID()}` },
    });

    await expect(settleWithdrawal(payout.id, "SUCCESS", { adminId: admin.id, reference: "TRF123" })).rejects.toThrow("Verify this organizer");
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } })).status).toBe("PENDING");
    await setOrganizerVerified(organizer.id, true, admin);
    expect(await settleWithdrawal(payout.id, "SUCCESS", { adminId: admin.id, reference: "TRF123" })).toBe(true);
  });

  it("organizers can ask to be verified early, once they've added their bank account; deciding clears the request", async () => {
    const admin = await makeUser({ role: "ADMIN" });
    const organizer = await makeUser({ role: "ORGANIZER", organizerVerified: false });
    signedIn = organizer;
    const noAccount = await getVerified();
    expect(noAccount.status).toBe(400);
    expect((await noAccount.json()).error).toContain("bank account");

    await prisma.payoutAccount.create({
      data: { userId: organizer.id, bankCode: "058", bankName: "GTBank", accountNumber: "0123456789", accountName: "Drama Club" },
    });
    expect((await getVerified()).status).toBe(200);
    const asked = (await fresh(organizer.id)).verificationRequestedAt;
    expect(asked).not.toBeNull();
    expect((await getVerified()).status).toBe(200); // asking twice changes nothing
    expect((await fresh(organizer.id)).verificationRequestedAt).toEqual(asked);
    expect(await prisma.auditLog.count({ where: { action: "VERIFICATION_REQUESTED", targetId: organizer.id } })).toBe(1);

    await setOrganizerVerified(organizer.id, true, admin);
    expect((await fresh(organizer.id)).verificationRequestedAt).toBeNull();
    signedIn = await fresh(organizer.id);
    expect((await getVerified()).status).toBe(400); // already verified

    signedIn = await makeUser();
    expect((await getVerified()).status).toBe(403); // students start hosting first
  });
});
