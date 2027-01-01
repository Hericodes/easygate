import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { makeUser, resetDb } from "./helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }),
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string | { name: string }) => void jar.delete(typeof n === "string" ? n : n.name),
  }),
}));
let profile = { sub: "g-1", email: "ada@gmail.test", name: "Ada Obi" };
vi.mock("@/lib/google", async (original) => ({
  ...(await original<typeof import("@/lib/google")>()),
  googleEnabled: () => true,
  exchangeCode: vi.fn(async () => profile),
}));
const { GET: start } = await import("@/app/api/auth/google/route");
const { GET: callback } = await import("@/app/api/auth/google/callback/route");
const { POST: redeem } = await import("@/app/api/auth/google/app/route");

const secret = () => {
  const verifier = crypto.randomBytes(32).toString("hex");
  return { verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url") };
};
/** Goes through Google and returns where the browser is sent at the end. */
async function throughGoogle(query: string, answer = "code=abc") {
  const res = await start(new Request(`http://x/api/auth/google?${query}`));
  const cookie = res.cookies.get("eg_oauth");
  if (!cookie) return res.headers.get("location")!;
  jar.set("eg_oauth", cookie.value);
  const state = JSON.parse(cookie.value).state;
  return (await callback(new Request(`http://x/api/auth/google/callback?${answer}&state=${state}`))).headers.get("location")!;
}
const swap = async (code: string, verifier: string) => {
  const res = await redeem(new Request("http://x", { method: "POST", body: JSON.stringify({ code, verifier }) }));
  return { status: res.status, body: await res.json() };
};
const codeIn = (url: string) => new URL(url).searchParams.get("code")!;

beforeEach(async () => {
  await resetDb();
  jar.clear();
  profile = { sub: "g-1", email: "ada@gmail.test", name: "Ada Obi" };
});

describe("Continue with Google in the phone app", () => {
  it("gives the app a code that works once, only with its own secret, and never signs the browser in", async () => {
    const phone = secret();
    const back = await throughGoogle(`app=${phone.challenge}`);
    expect(back).toMatch(/^look4event:\/\/google-login\?code=/);
    expect(jar.has("eg_session")).toBe(false);
    const code = codeIn(back);
    expect((await swap(code, secret().verifier)).status).toBe(400); // another app that caught the link
    const ok = await swap(code, phone.verifier);
    expect(ok.status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "ada@gmail.test" } });
    const { payload } = await jwtVerify(ok.body.token, new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-secret"));
    expect(payload.sub).toBe(user.id);
    expect((await swap(code, phone.verifier)).status).toBe(400);
    expect(JSON.stringify(await prisma.authToken.findMany())).not.toContain(code);
  });

  it("signs in to the account that already has the email", async () => {
    const me = await makeUser();
    profile = { sub: "g-2", email: me.email, name: "Me" };
    const phone = secret();
    await swap(codeIn(await throughGoogle(`app=${phone.challenge}`)), phone.verifier);
    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.user.findFirstOrThrow()).googleId).toBe("g-2");
  });

  it("expires after 2 minutes", async () => {
    const phone = secret();
    const code = codeIn(await throughGoogle(`app=${phone.challenge}`));
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await swap(code, phone.verifier)).status).toBe(400);
  });

  it("tells the app when it's cancelled or malformed", async () => {
    expect(await throughGoogle(`app=${secret().challenge}`, "error=access_denied")).toBe("look4event://google-login?error=google-cancelled");
    expect(await throughGoogle("app=short")).toBe("look4event://google-login?error=google-failed");
  });

  it("the website's own sign-in still works as before", async () => {
    expect(await throughGoogle("next=/tickets")).toBe("http://x/tickets");
    expect(jar.has("eg_session")).toBe(true);
    jar.clear();
    expect(await throughGoogle("next=/tickets", "error=access_denied")).toBe("http://x/login?error=google-cancelled");
    const lost = await callback(new Request("http://x/api/auth/google/callback?code=a&state=b"));
    expect(lost.headers.get("location")).toBe("http://x/login?error=google-expired");
  });
});
