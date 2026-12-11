import crypto from "crypto";
import { afterEach, describe, expect, it } from "vitest";
import { isValidWebhook, verifyLegacyHeader, verifySignedHeader } from "@/lib/paystack";

const body = Buffer.from('{"event":"charge.success","data":{"reference":"L4E_x","amount":150000}}');
const SECRET = "whsec_test_secret";
const now = 1_760_270_400;
const sign = (secret: string, t: number, raw = body) => crypto.createHmac("sha512", secret).update(`${t}.`).update(raw).digest("hex");
const header = (t: number, ...sigs: string[]) => [`t=${t}`, ...sigs.map((s, i) => `v1=whk_${i}:${s}`)].join(",");

describe("Paystack-Signature (webhook signing secret)", () => {
  it("accepts a correctly signed event", () => {
    expect(verifySignedHeader(body, header(now, sign(SECRET, now)), [SECRET], now)).toBe(true);
  });

  it("accepts any of several signatures (secret rotation)", () => {
    expect(verifySignedHeader(body, header(now, sign("whsec_old", now), sign(SECRET, now)), [SECRET], now)).toBe(true);
  });

  it("rejects a changed body, a wrong secret and a malformed header", () => {
    expect(verifySignedHeader(Buffer.from(body.toString() + " "), header(now, sign(SECRET, now)), [SECRET], now)).toBe(false);
    expect(verifySignedHeader(body, header(now, sign("whsec_other", now)), [SECRET], now)).toBe(false);
    expect(verifySignedHeader(body, `v1=whk_0:${sign(SECRET, now)}`, [SECRET], now)).toBe(false);
    expect(verifySignedHeader(body, `t=${now},t=${now},v1=whk_0:${sign(SECRET, now)}`, [SECRET], now)).toBe(false);
    expect(verifySignedHeader(body, null, [SECRET], now)).toBe(false);
  });

  it("rejects events signed more than 5 minutes away from now (replays)", () => {
    const old = now - 301;
    expect(verifySignedHeader(body, header(old, sign(SECRET, old)), [SECRET], now)).toBe(false);
    const recent = now - 299;
    expect(verifySignedHeader(body, header(recent, sign(SECRET, recent)), [SECRET], now)).toBe(true);
  });
});

describe("x-paystack-signature (secret key)", () => {
  const key = "sk_test_abc";
  const legacy = crypto.createHmac("sha512", key).update(body).digest("hex");

  it("accepts the secret-key signature and rejects anything else", () => {
    expect(verifyLegacyHeader(body, legacy, key)).toBe(true);
    expect(verifyLegacyHeader(body, legacy, "sk_test_other")).toBe(false);
    expect(verifyLegacyHeader(body, "abc", key)).toBe(false);
    expect(verifyLegacyHeader(body, legacy, undefined)).toBe(false);
  });
});

describe("isValidWebhook", () => {
  afterEach(() => {
    process.env.PAYSTACK_WEBHOOK_SECRET = "";
    process.env.PAYSTACK_SECRET_KEY = "";
  });

  it("accepts either header, and nothing unsigned", () => {
    process.env.PAYSTACK_WEBHOOK_SECRET = SECRET;
    process.env.PAYSTACK_SECRET_KEY = "sk_test_abc";
    const t = Math.floor(Date.now() / 1000);
    expect(isValidWebhook(body, new Headers({ "Paystack-Signature": header(t, sign(SECRET, t)) }))).toBe(true);
    const legacy = crypto.createHmac("sha512", "sk_test_abc").update(body).digest("hex");
    expect(isValidWebhook(body, new Headers({ "x-paystack-signature": legacy }))).toBe(true);
    expect(isValidWebhook(body, new Headers())).toBe(false);
  });
});
