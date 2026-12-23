import { createHmac, timingSafeEqual } from "crypto";

/**
 * The Avenz Lab payment hub. Look4Event is a partner product of Avenz Lab: buyers pay Avenz Lab through the hub
 * (which runs the Paystack checkout with Avenz Lab's keys), and the hub tells Look4Event with a signed webhook.
 * Look4Event holds no Paystack key, so it can't move money itself; refunds go through the hub's API.
 *
 * Trust model:
 * - A webhook is only a signed *trigger*: Look4Event checks the signature, then re-fetches the payment from the hub
 *   and trusts only that record.
 * - The browser coming back from the checkout is never proof of payment: it is checked with the hub too.
 *
 * Settings (server only): AVENZ_BASE_URL, AVENZ_PRODUCT_ID, AVENZ_API_KEY (avz_test_… / avz_live_…),
 * AVENZ_WEBHOOK_SECRET (whsec_…), and AVENZ_LIVE_APPROVED=true to allow a live key. Without AVENZ_API_KEY, development
 * uses the mock checkout instead.
 */

export class AvenzConfigError extends Error {
  name = "AvenzConfigError";
}
/** The hub answered no (4xx). `code` is "<http status>:<hub error> | <hub message>", safe to log. */
export class AvenzRejectedError extends Error {
  name = "AvenzRejectedError";
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Avenz hub refused the request (${code})`);
  }
}
/** The hub couldn't be reached or failed (network, timeout, 5xx, 429): the outcome is unknown, try again later. */
export class AvenzUnavailableError extends Error {
  name = "AvenzUnavailableError";
}

export type AvenzConfig = { baseUrl: URL; productId: string; apiKey: string; webhookSecret: string; mode: "test" | "live" };

/** True when the hub is set up (production needs it; development without it uses the mock checkout). */
export const avenzEnabled = (env: Record<string, string | undefined> = process.env) => Boolean(env.AVENZ_API_KEY?.trim());

export function parseAvenzConfig(env: Record<string, string | undefined> = process.env): AvenzConfig {
  const rawBase = env.AVENZ_BASE_URL?.trim() ?? "";
  const productId = env.AVENZ_PRODUCT_ID?.trim() ?? "";
  const apiKey = env.AVENZ_API_KEY?.trim() ?? "";
  const webhookSecret = env.AVENZ_WEBHOOK_SECRET?.trim() ?? "";
  const missing = [!rawBase && "AVENZ_BASE_URL", !productId && "AVENZ_PRODUCT_ID", !apiKey && "AVENZ_API_KEY", !webhookSecret && "AVENZ_WEBHOOK_SECRET"].filter(Boolean);
  if (missing.length) throw new AvenzConfigError(`The Avenz payment hub is not configured. Set ${missing.join(", ")}.`);
  let baseUrl: URL;
  try {
    baseUrl = new URL(rawBase);
  } catch {
    throw new AvenzConfigError("AVENZ_BASE_URL must be a full URL, e.g. https://avenz-lab-live-production.up.railway.app.");
  }
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && env.NODE_ENV !== "production")) {
    throw new AvenzConfigError("AVENZ_BASE_URL must use HTTPS.");
  }
  if (baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) {
    throw new AvenzConfigError("AVENZ_BASE_URL must be just the hub's address, with no path.");
  }
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(productId)) throw new AvenzConfigError("AVENZ_PRODUCT_ID must be the hub's product id, e.g. look4event.");
  const mode = apiKey.startsWith("avz_live_") ? "live" : apiKey.startsWith("avz_test_") ? "test" : null;
  if (!mode) throw new AvenzConfigError("AVENZ_API_KEY must be an Avenz API key (avz_test_… or avz_live_…).");
  if (!webhookSecret.startsWith("whsec_")) {
    throw new AvenzConfigError(
      `AVENZ_WEBHOOK_SECRET must be the webhook secret (whsec_…)${webhookSecret.startsWith("avz_") ? ": AVENZ_API_KEY and AVENZ_WEBHOOK_SECRET look swapped" : ""}.`,
    );
  }
  if (mode === "live" && env.AVENZ_LIVE_APPROVED !== "true") {
    throw new AvenzConfigError("A live Avenz key is set but live payments aren't approved. Use an avz_test_ key, or set AVENZ_LIVE_APPROVED=true.");
  }
  return { baseUrl, productId, apiKey, webhookSecret, mode };
}

/** How far a webhook's signed time may be from now. The hub signs each delivery attempt afresh. */
export const AVENZ_SIGNATURE_TOLERANCE_SECONDS = 300;

/** `X-Avenz-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "${t}.${rawBody}">`, checked in constant time. */
export function verifyAvenzSignature(rawBody: string, header: string | null | undefined, secret: string, nowMs = Date.now()) {
  if (!header || !secret) return false;
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const at = piece.indexOf("=");
    if (at > 0) parts.set(piece.slice(0, at).trim(), piece.slice(at + 1).trim());
  }
  const t = parts.get("t") ?? "";
  const v1 = parts.get("v1") ?? "";
  if (!/^\d{1,12}$/.test(t) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > AVENZ_SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Why the hub refused, short enough to log (its error code, message and field names; never keys or customer data). */
export function rejectionCode(body: unknown) {
  if (!body || typeof body !== "object") return "no_body";
  const b = body as { error?: unknown; message?: unknown; details?: unknown };
  const parts = [typeof b.error === "string" ? b.error : "unknown"];
  if (typeof b.message === "string" && b.message) parts.push(b.message);
  if (Array.isArray(b.details)) {
    const fields = b.details.map((d) => (d && typeof d === "object" && typeof (d as { field?: unknown }).field === "string" ? (d as { field: string }).field : "")).filter(Boolean);
    if (fields.length) parts.push(`fields: ${fields.join(", ")}`);
  }
  return parts.join(" | ").replace(/[\r\n]+/g, " ").slice(0, 200);
}

const TIMEOUT_MS = 15_000;

async function request<T>(path: string, init: { method: "GET" | "POST"; body?: unknown } = { method: "GET" }): Promise<T> {
  const { baseUrl, apiKey } = parseAvenzConfig();
  let res: Response;
  try {
    res = await fetch(new URL(path, baseUrl), {
      method: init.method,
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new AvenzUnavailableError(timedOut ? "Avenz hub request timed out" : "Avenz hub could not be reached");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* checked below */
  }
  if (res.status >= 500 || res.status === 429) throw new AvenzUnavailableError(`Avenz hub answered HTTP ${res.status}`);
  if (!res.ok) throw new AvenzRejectedError(res.status, `${res.status}:${rejectionCode(body)}`);
  if (!body || typeof body !== "object") throw new AvenzUnavailableError("Avenz hub returned an unreadable answer");
  return body as T;
}

/** The hub's record of a payment (amounts in kobo). */
export type AvenzPayment = {
  avenz_ref: string;
  product_id: string;
  product_ref: string;
  amount: number;
  currency: string;
  status: "PENDING" | "SUCCESS" | "FAILED" | "REFUNDED";
  checkout_url: string;
  paid_at: string | null;
  refunded_amount: number;
};

export type AvenzRefund = {
  refund_ref: string;
  refund_key: string | null;
  amount: number;
  status: "PENDING" | "SUCCESS" | "FAILED";
  failure_reason: string | null;
};

/** Customer details as the hub accepts them (name up to 100 characters). */
function customer(c: { name: string; email: string }) {
  return { name: c.name.trim().slice(0, 100) || "Look4Event customer", email: c.email };
}

/** A line shown under the title on the hub's checkout, e.g. { label: "Ticket", value: "2 × VIP" }. */
export type AvenzDetail = { label: string; value: string };

/** The hub takes up to 4 details, labels up to 20 characters and values up to 60: longer text is shortened, not refused. */
export function avenzDetails(details: AvenzDetail[] | undefined): AvenzDetail[] {
  const cut = (text: string, max: number) => {
    const t = text.replace(/\s+/g, " ").trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  };
  return (details ?? [])
    .map((d) => ({ label: cut(d.label, 20), value: cut(d.value, 60) }))
    .filter((d) => d.label && d.value)
    .slice(0, 4);
}

/**
 * Starts a hub payment for one of our references and returns the checkout link to send the buyer to. Calling it
 * again with the same reference and amount returns the same payment. The buyer comes back to `returnUrl` (we add
 * nothing; the hub appends ?avenz_ref=&product_ref=&status=).
 */
export async function createAvenzPayment(input: {
  reference: string;
  amountKobo: number;
  /** The big title on the checkout (the event's name). */
  description: string;
  /** Up to 4 short lines under the title (see avenzDetails). */
  details?: AvenzDetail[];
  customer: { name: string; email: string };
  returnUrl: string;
  metadata?: Record<string, string | number>;
}) {
  const details = avenzDetails(input.details);
  const { productId, baseUrl } = parseAvenzConfig();
  const payment = await request<AvenzPayment>("/api/payments/create", {
    method: "POST",
    body: {
      product_id: productId,
      product_ref: input.reference,
      amount: input.amountKobo,
      currency: "NGN",
      description: input.description.slice(0, 200) || "Look4Event",
      ...(details.length ? { details } : {}),
      customer: customer(input.customer),
      success_url: input.returnUrl,
      cancel_url: input.returnUrl,
      metadata: input.metadata,
    },
  });
  if (payment.product_ref !== input.reference || !payment.checkout_url) throw new AvenzUnavailableError("Avenz hub returned an incomplete payment");
  // The buyer is only ever sent to the hub's own checkout page.
  if (new URL(payment.checkout_url).origin !== baseUrl.origin) throw new AvenzUnavailableError("Avenz hub returned an unexpected checkout link");
  return payment;
}

/** The hub's current record for one of our references, or null if the hub has none. */
export async function getAvenzPayment(reference: string): Promise<AvenzPayment | null> {
  try {
    return await request<AvenzPayment>(`/api/payments/by-product-ref/${encodeURIComponent(reference)}`);
  } catch (err) {
    if (err instanceof AvenzRejectedError && err.status === 404) return null;
    throw err;
  }
}

/**
 * Asks the hub to refund a payment (all that's left, or `amountKobo`). `refundKey` is our idempotency key: the same key
 * never refunds twice; use a new one to try again after a failure. The outcome usually arrives later by webhook.
 */
export function refundAvenzPayment(reference: string, input: { refundKey: string; reason: string; amountKobo?: number }) {
  return request<AvenzRefund & { payment: AvenzPayment }>(`/api/payments/by-product-ref/${encodeURIComponent(reference)}/refunds`, {
    method: "POST",
    body: {
      refund_key: input.refundKey,
      reason: input.reason.trim().slice(0, 200).padEnd(3, "."),
      ...(input.amountKobo ? { amount: input.amountKobo } : {}),
    },
  });
}

/** A payment's refunds at the hub (oldest first). */
export async function listAvenzRefunds(reference: string): Promise<AvenzRefund[]> {
  return (await request<{ refunds: AvenzRefund[] }>(`/api/payments/by-product-ref/${encodeURIComponent(reference)}/refunds`)).refunds;
}

export type Bank = { name: string; code: string };

/** Nigerian banks (read-only lookup through the hub). */
export async function listAvenzBanks(): Promise<Bank[]> {
  return (await request<{ banks: Bank[] }>("/api/banks")).banks;
}

/** The name on a bank account, or null when the bank has no such account. */
export async function resolveAvenzAccount(accountNumber: string, bankCode: string): Promise<string | null> {
  const qs = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
  try {
    return (await request<{ account_name: string }>(`/api/banks/resolve?${qs}`)).account_name;
  } catch (err) {
    if (err instanceof AvenzRejectedError && (err.status === 404 || err.status === 422)) return null;
    throw err;
  }
}

/** The webhook fields Look4Event reads; everything else is ignored. */
export type AvenzWebhook = { event: string; productId: string; productRef: string; refundKey: string | null };

export function parseAvenzWebhook(rawBody: string): AvenzWebhook | null {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const r = body as { event?: unknown; product_id?: unknown; product_ref?: unknown; refund?: { refund_key?: unknown } };
  if (typeof r.event !== "string" || typeof r.product_id !== "string") return null;
  if (typeof r.product_ref !== "string" || !r.product_ref || r.product_ref.length > 100) return null;
  const refundKey = r.refund && typeof r.refund.refund_key === "string" ? r.refund.refund_key : null;
  return { event: r.event, productId: r.product_id, productRef: r.product_ref, refundKey };
}
