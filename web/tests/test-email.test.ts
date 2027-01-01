import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { makeUser, resetDb } from "./helpers";

let signedIn: SessionUser | null = null;
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: vi.fn(async () => signedIn),
}));
let answer: () => Response = () => Response.json({ id: "ok" });
const resend = vi.fn(async (_url: string, _init?: RequestInit) => answer());
vi.stubGlobal("fetch", resend);
const { POST } = await import("@/app/api/admin/test-email/route");
const send = async () => {
  const res = await POST();
  return { status: res.status, body: await res.json() };
};

beforeEach(async () => {
  await resetDb();
  resend.mockClear();
  answer = () => Response.json({ id: "ok" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("RESEND_API_KEY", "secret-key");
  vi.stubEnv("EMAIL_FROM", "Look4Event <tickets@look4event.test>");
  signedIn = await makeUser({ role: "ADMIN" });
});
afterEach(() => vi.unstubAllEnvs());

describe("the admin's test email", () => {
  it("is only for admins, goes only to their own address, and is limited", async () => {
    const admin = signedIn!;
    for (const who of [null, await makeUser(), await makeUser({ role: "ORGANIZER" })]) {
      signedIn = who;
      expect((await send()).status).toBe(403);
    }
    expect(resend).not.toHaveBeenCalled();
    signedIn = admin;
    const r = await send();
    expect(r.body).toEqual({ ok: true, to: admin.email, from: "Look4Event <tickets@look4event.test>" });
    expect(JSON.parse(String(resend.mock.calls[0][1]!.body)).to).toEqual([admin.email]);
    for (let i = 0; i < 4; i++) await send();
    expect((await send()).status).toBe(429);
  });

  it.each([
    [401, "API key is invalid", "RESEND_API_KEY"],
    [403, "The look4event.test domain is not verified.", "hasn't verified"],
    [422, "Invalid `from` field.", "EMAIL_FROM"],
    [429, "You have reached your daily email sending quota", "limit"],
    [500, "Oops", "having a problem"],
  ])("says what Resend answered and what to do: %i", async (status, message, fix) => {
    answer = () => Response.json({ message }, { status });
    const { body } = await send();
    expect(body.ok).toBe(false);
    expect(body.reason).toContain(`${status}: ${message}`);
    expect(body.fix).toContain(fix);
    expect(JSON.stringify(body)).not.toContain("secret-key");
  });

  it("explains a missing key, the test sender, and no connection", async () => {
    answer = () => {
      throw new Error("offline");
    };
    expect((await send()).body.fix).toContain("couldn't reach");
    answer = () => Response.json({ id: "ok" });
    vi.stubEnv("EMAIL_FROM", "");
    expect((await send()).body).toMatchObject({ ok: true, warning: expect.stringContaining("test address") });
    answer = () => Response.json({ message: "You can only send testing emails to your own email address" }, { status: 403 });
    expect((await send()).body.fix).toContain("test address");
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await send()).body.reason).toContain("RESEND_API_KEY is missing");
  });
});
