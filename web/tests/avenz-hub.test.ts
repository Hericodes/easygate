import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { avenzDetails, createAvenzPayment, parseAvenzConfig, verifyAvenzSignature, type AvenzPayment, type AvenzRefund } from "@/lib/avenz";
import { reconcileHubRefunds, syncPayment } from "@/lib/payments";
import { createOrder, fulfillOrder, markRefundFailed, refundKey, refundOrder } from "@/lib/tickets";
import { POST as webhook } from "@/app/api/webhooks/avenz/route";
import { makeEvent, makeUser, resetDb } from "./helpers";

const HUB = "https://hub.test";
const SECRET = "whsec_test_secret";
const ENV = { AVENZ_BASE_URL: HUB, AVENZ_PRODUCT_ID: "look4event", AVENZ_API_KEY: "avz_test_key", AVENZ_WEBHOOK_SECRET: SECRET };

/** A small stand-in for the hub's product API, enough for Look4Event's calls. */
const hub = {
  payments: new Map<string, AvenzPayment>(),
  refunds: new Map<string, AvenzRefund[]>(),
  down: false,
  refundStatus: "PENDING" as AvenzRefund["status"],
  refundRequests: [] as { ref: string; body: { refund_key: string; reason: string } }[],
  created: [] as Record<string, unknown>[],
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function setPayment(ref: string, status: AvenzPayment["status"], amount: number) {
  hub.payments.set(ref, {
    avenz_ref: `AVZ_${ref}`,
    product_id: "look4event",
    product_ref: ref,
    amount,
    currency: "NGN",
    status,
    checkout_url: `${HUB}/pay/AVZ_${ref}`,
    paid_at: status === "PENDING" ? null : new Date().toISOString(),
    refunded_amount: status === "REFUNDED" ? amount : 0,
  });
}

async function fakeHub(input: string | URL | Request, init?: RequestInit) {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== HUB) throw new Error(`unexpected request to ${url.origin}`);
  if (hub.down) return json(503, { error: "unavailable" });
  if (new Headers(init?.headers).get("authorization") !== `Bearer ${ENV.AVENZ_API_KEY}`) return json(401, { error: "invalid_api_key" });
  if (url.pathname === "/api/payments/create" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    hub.created.push(body);
    setPayment(body.product_ref, "PENDING", body.amount);
    return json(201, hub.payments.get(body.product_ref));
  }
  const m = url.pathname.match(/^\/api\/payments\/by-product-ref\/([^/]+)(\/refunds)?$/);
  if (!m) return json(404, { error: "not_found" });
  const ref = decodeURIComponent(m[1]);
  const payment = hub.payments.get(ref);
  if (!payment) return json(404, { error: "payment_not_found" });
  if (!m[2]) return json(200, payment);
  const list = hub.refunds.get(ref) ?? [];
  if (init?.method !== "POST") return json(200, { refunds: list });

  const body = JSON.parse(String(init.body));
  hub.refundRequests.push({ ref, body });
  const existing = list.find((r) => r.refund_key === body.refund_key);
  if (existing) return json(200, { ...existing, idempotent_replay: true, payment });
  if (payment.status !== "SUCCESS") return json(422, { error: "payment_not_refundable" });
  const refund: AvenzRefund = { refund_ref: `RF_${list.length + 1}`, refund_key: body.refund_key, amount: payment.amount, status: hub.refundStatus, failure_reason: null };
  if (refund.status === "SUCCESS") Object.assign(payment, { status: "REFUNDED", refunded_amount: payment.amount });
  hub.refunds.set(ref, [...list, refund]);
  return json(201, { ...refund, payment });
}

function signed(body: unknown, { secret = SECRET, at = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(body);
  const v1 = crypto.createHmac("sha256", secret).update(`${at}.${raw}`).digest("hex");
  return new Request("http://localhost/api/webhooks/avenz", { method: "POST", body: raw, headers: { "x-avenz-signature": `t=${at},v1=${v1}` } });
}

async function pendingOrder(quantity = 2) {
  const { ticketType } = await makeEvent({ priceKobo: 200_000 });
  const { order } = await createOrder({ user: await makeUser(), ticketTypeId: ticketType.id, quantity });
  return { order, ticketType };
}

async function paidOrder() {
  const { order, ticketType } = await pendingOrder();
  setPayment(order.reference, "SUCCESS", order.amountKobo);
  await fulfillOrder(order.reference, order.amountKobo);
  return { order, ticketType };
}

const orderNow = (reference: string) => prisma.order.findUniqueOrThrow({ where: { reference }, include: { tickets: true } });

beforeEach(async () => {
  await resetDb();
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", vi.fn(fakeHub));
  hub.payments.clear();
  hub.refunds.clear();
  hub.down = false;
  hub.refundStatus = "PENDING";
  hub.refundRequests = [];
  hub.created = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("hub settings", () => {
  it("accepts a complete test setup", () => {
    expect(parseAvenzConfig(ENV)).toMatchObject({ productId: "look4event", mode: "test" });
  });

  it("says what's wrong with a bad setup", () => {
    expect(() => parseAvenzConfig({})).toThrow("Set AVENZ_BASE_URL, AVENZ_PRODUCT_ID, AVENZ_API_KEY, AVENZ_WEBHOOK_SECRET");
    expect(() => parseAvenzConfig({ ...ENV, AVENZ_API_KEY: SECRET, AVENZ_WEBHOOK_SECRET: "avz_test_key" })).toThrow("Avenz API key");
    expect(() => parseAvenzConfig({ ...ENV, AVENZ_WEBHOOK_SECRET: "avz_test_key" })).toThrow("look swapped");
    expect(() => parseAvenzConfig({ ...ENV, AVENZ_BASE_URL: `${HUB}/api` })).toThrow("no path");
    expect(() => parseAvenzConfig({ ...ENV, AVENZ_BASE_URL: "http://hub.test", NODE_ENV: "production" })).toThrow("HTTPS");
  });

  it("needs live payments approved before using a live key", () => {
    const live = { ...ENV, AVENZ_API_KEY: "avz_live_key" };
    expect(() => parseAvenzConfig(live)).toThrow("aren't approved");
    expect(parseAvenzConfig({ ...live, AVENZ_LIVE_APPROVED: "true" }).mode).toBe("live");
  });
});

describe("what the hub's checkout shows", () => {
  it("sends the title and up to 4 short details, shortening long text instead of being refused", async () => {
    const longTitle = "Lagos Tech & Creative Summit 2027: Full Access Pass with Workshops and the Afterparty";
    await createAvenzPayment({
      reference: "L4E_T1",
      amountKobo: 500_000,
      description: "Free-event fee",
      details: [{ label: "Event", value: longTitle }],
      customer: { name: "Ada", email: "ada@example.com" },
      returnUrl: "https://look4event.test/api/payments/verify",
    });
    const sent = hub.created[0];
    expect(sent.description).toBe("Free-event fee");
    const details = sent.details as { label: string; value: string }[];
    expect(details).toHaveLength(1);
    expect(details[0].label).toBe("Event");
    expect(details[0].value.length).toBeLessThanOrEqual(60);
    expect(details[0].value.endsWith("…")).toBe(true);
    expect(longTitle.startsWith(details[0].value.slice(0, -1))).toBe(true);
  });

  it("keeps details within the hub's limits", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ label: `Line ${i}`, value: `Value ${i}` }));
    expect(avenzDetails(many)).toHaveLength(4);
    expect(avenzDetails([{ label: "A label much longer than twenty", value: "x" }])[0].label.length).toBeLessThanOrEqual(20);
    expect(avenzDetails([{ label: "  ", value: "x" }, { label: "Ticket", value: " 2 ×   VIP " }])).toEqual([{ label: "Ticket", value: "2 × VIP" }]);
    expect(avenzDetails(undefined)).toEqual([]);
  });

  it("sends no details field when there are none (as before)", async () => {
    await createAvenzPayment({ reference: "L4E_T2", amountKobo: 500_000, description: "Show", customer: { name: "Ada", email: "ada@example.com" }, returnUrl: "https://look4event.test/api/payments/verify" });
    expect(hub.created[0]).not.toHaveProperty("details");
  });
});

describe("webhook signatures", () => {
  const raw = '{"event":"payment.succeeded"}';
  const sign = (secret: string, t: number) => `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
  const now = Math.floor(Date.now() / 1000);

  it("accepts the hub's signature and nothing else", () => {
    expect(verifyAvenzSignature(raw, sign(SECRET, now), SECRET)).toBe(true);
    expect(verifyAvenzSignature(raw, sign("whsec_other", now), SECRET)).toBe(false);
    expect(verifyAvenzSignature(`${raw} `, sign(SECRET, now), SECRET)).toBe(false); // body changed
    expect(verifyAvenzSignature(raw, sign(SECRET, now - 600), SECRET)).toBe(false); // too old to replay
    expect(verifyAvenzSignature(raw, "t=abc,v1=xyz", SECRET)).toBe(false);
    expect(verifyAvenzSignature(raw, null, SECRET)).toBe(false);
  });
});

describe("payments through the hub", () => {
  it("issues the tickets once the hub has the payment, however many times it's checked", async () => {
    const { order } = await pendingOrder();
    setPayment(order.reference, "SUCCESS", order.amountKobo);
    expect((await syncPayment(order.reference)).kind).toBe("paid");
    expect((await syncPayment(order.reference)).kind).toBe("paid");
    const saved = await orderNow(order.reference);
    expect(saved.status).toBe("PAID");
    expect(saved.tickets).toHaveLength(2);
  });

  it("frees the seats when the payment failed, or the buyer gave up", async () => {
    const a = await pendingOrder();
    setPayment(a.order.reference, "FAILED", a.order.amountKobo);
    expect((await syncPayment(a.order.reference)).kind).toBe("failed");
    expect((await orderNow(a.order.reference)).status).toBe("FAILED");

    const b = await pendingOrder();
    setPayment(b.order.reference, "PENDING", b.order.amountKobo);
    expect((await syncPayment(b.order.reference)).kind).toBe("pending");
    expect((await orderNow(b.order.reference)).status).toBe("PENDING"); // still paying
    await syncPayment(b.order.reference, { gaveUp: true });
    expect((await orderNow(b.order.reference)).status).toBe("FAILED");
  });

  it("does nothing for a payment the hub doesn't know", async () => {
    const { order } = await pendingOrder();
    expect((await syncPayment(order.reference)).kind).toBe("unknown");
    expect((await orderNow(order.reference)).status).toBe("PENDING");
  });

  it("voids the tickets when Avenz Lab refunds a payment from the hub", async () => {
    const { order } = await paidOrder();
    setPayment(order.reference, "REFUNDED", order.amountKobo);
    expect((await syncPayment(order.reference)).kind).toBe("refunded");
    const saved = await orderNow(order.reference);
    expect(saved.status).toBe("REFUNDED");
    expect(saved.tickets.every((t) => t.voidedAt)).toBe(true);
  });
});

describe("refunds through the hub", () => {
  it("asks the hub once, with a key for this attempt, and waits for it to confirm", async () => {
    const { order, ticketType } = await paidOrder();
    expect(await refundOrder(order.id, "Event postponed")).toBe("REFUND_PENDING");
    expect(await refundOrder(order.id, "Event postponed")).toBe("REFUND_PENDING"); // a second click
    expect(hub.refundRequests).toHaveLength(1);

    const saved = await orderNow(order.reference);
    expect(saved.status).toBe("REFUND_PENDING");
    expect(hub.refundRequests[0].body).toMatchObject({ refund_key: refundKey(order.reference, saved.refundRequestedAt!), reason: "Event postponed" });
    expect(saved.tickets.every((t) => t.voidedAt)).toBe(true);
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } })).sold).toBe(0);

    // The hub's payment.refunded webhook closes it.
    setPayment(order.reference, "REFUNDED", order.amountKobo);
    expect((await webhook(signed({ event: "payment.refunded", product_id: "look4event", product_ref: order.reference }))).status).toBe(200);
    expect((await orderNow(order.reference)).status).toBe("REFUNDED");
  });

  it("is done at once when the hub refunds straight away", async () => {
    const { order } = await paidOrder();
    hub.refundStatus = "SUCCESS";
    expect(await refundOrder(order.id, "Sold out")).toBe("REFUNDED");
    expect((await orderNow(order.reference)).status).toBe("REFUNDED");
  });

  it("leaves it to retry when the hub can't be reached, then retries with a new key", async () => {
    const { order } = await paidOrder();
    hub.down = true;
    expect(await refundOrder(order.id, "Event cancelled")).toBe("REFUND_PENDING");
    let saved = await orderNow(order.reference);
    expect(saved).toMatchObject({ status: "REFUND_PENDING", refundRequestedAt: null }); // admins see "Retry refund"

    hub.down = false;
    await refundOrder(order.id, "Event cancelled");
    saved = await orderNow(order.reference);
    expect(saved.refundRequestedAt).not.toBeNull();
    expect(hub.refundRequests.at(-1)!.body.refund_key).toBe(refundKey(order.reference, saved.refundRequestedAt!));
  });

  it("only lets the failure of the current attempt reset it", async () => {
    const { order } = await paidOrder();
    await refundOrder(order.id, "Event cancelled");
    const { refundRequestedAt } = await orderNow(order.reference);

    await markRefundFailed(order.reference, `${order.reference}:refund:1`); // an older attempt
    expect((await orderNow(order.reference)).refundRequestedAt).toEqual(refundRequestedAt);

    const res = await webhook(
      signed({ event: "payment.refund_failed", product_id: "look4event", product_ref: order.reference, refund: { refund_key: refundKey(order.reference, refundRequestedAt!) } }),
    );
    expect(res.status).toBe(200);
    expect((await orderNow(order.reference)).refundRequestedAt).toBeNull();
  });

  it("daily: closes refunds the hub finished, and retries ones it never got", async () => {
    const done = await paidOrder();
    const lost = await paidOrder();
    const waiting = await paidOrder();
    for (const o of [done, lost, waiting]) await refundOrder(o.order.id, "Event cancelled");
    const twoHoursAgo = new Date(Date.now() - 2 * 3600e3);
    for (const o of [done, lost]) {
      // As if asked two hours ago. The hub never got `lost`'s request (it only has an unrelated refund).
      hub.refunds.get(o.order.reference)![0].refund_key = o === lost ? "something-else" : refundKey(o.order.reference, twoHoursAgo);
      await prisma.order.update({ where: { id: o.order.id }, data: { refundRequestedAt: twoHoursAgo } });
    }
    setPayment(done.order.reference, "REFUNDED", done.order.amountKobo);

    expect(await reconcileHubRefunds()).toEqual({ checked: 2, refunded: 1, failed: 1 });
    expect((await orderNow(done.order.reference)).status).toBe("REFUNDED");
    expect((await orderNow(lost.order.reference)).refundRequestedAt).toBeNull();
    expect((await orderNow(waiting.order.reference)).refundRequestedAt).not.toBeNull(); // asked under an hour ago
  });
});

describe("hub webhook", () => {
  it("refuses notifications that aren't signed by the hub", async () => {
    const { order } = await pendingOrder();
    setPayment(order.reference, "SUCCESS", order.amountKobo);
    const forged = signed({ event: "payment.succeeded", product_id: "look4event", product_ref: order.reference }, { secret: "whsec_guess" });
    expect((await webhook(forged)).status).toBe(401);
    expect((await orderNow(order.reference)).status).toBe("PENDING");
  });

  it("checks the payment with the hub rather than trusting the notification", async () => {
    const { order } = await pendingOrder();
    setPayment(order.reference, "PENDING", order.amountKobo);
    const res = await webhook(signed({ event: "payment.succeeded", product_id: "look4event", product_ref: order.reference, status: "SUCCESS" }));
    expect(res.status).toBe(200);
    expect((await orderNow(order.reference)).status).toBe("PENDING");

    setPayment(order.reference, "SUCCESS", order.amountKobo);
    await webhook(signed({ event: "payment.succeeded", product_id: "look4event", product_ref: order.reference }));
    expect((await orderNow(order.reference)).status).toBe("PAID");
  });

  it("ignores other products and events, and asks for a retry when the hub is down", async () => {
    const { order } = await pendingOrder();
    expect(await (await webhook(signed({ event: "payment.succeeded", product_id: "packam", product_ref: order.reference }))).json()).toEqual({ ignored: "another product" });
    expect((await webhook(signed({ event: "payment.created", product_id: "look4event", product_ref: order.reference }))).status).toBe(200);
    hub.down = true;
    expect((await webhook(signed({ event: "payment.succeeded", product_id: "look4event", product_ref: order.reference }))).status).toBe(500);
  });
});
