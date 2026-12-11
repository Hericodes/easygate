import crypto from "crypto";

const BASE = "https://api.paystack.co";

export const paystackEnabled = () => Boolean(process.env.PAYSTACK_SECRET_KEY);

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  const body = await res.json();
  if (!res.ok || !body.status) throw new Error(body.message ?? "Paystack request failed");
  return body.data as T;
}

export function initializeTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
  /** Split: send the organizer's share straight to their subaccount; `feeKobo` stays with Look4Event. */
  split?: { subaccountCode: string; feeKobo: number };
}) {
  return call<{ authorization_url: string; reference: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
      ...(input.split
        ? {
            subaccount: input.split.subaccountCode,
            // A flat amount for the main account; overrides the subaccount's percentage.
            transaction_charge: input.split.feeKobo,
            // Look4Event pays Paystack's processing fee, so the organizer gets exactly price - fee.
            bearer: "account",
          }
        : {}),
    }),
  });
}

export function verifyTransaction(reference: string) {
  return call<{ status: string; amount: number; reference: string }>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
}

/** Refunds a transaction in full (or `amountKobo` of it). Paystack confirms later with a refund.processed webhook. */
export function refundTransaction(reference: string, reason?: string, amountKobo?: number) {
  return call<{ status: string }>("/refund", {
    method: "POST",
    body: JSON.stringify({
      transaction: reference,
      ...(amountKobo ? { amount: amountKobo } : {}),
      ...(reason ? { merchant_note: reason.slice(0, 200), customer_note: reason.slice(0, 200) } : {}),
    }),
  });
}

export type Bank = { name: string; code: string };

/** Nigerian banks that can receive payouts. */
export async function listBanks(): Promise<Bank[]> {
  if (!paystackEnabled()) return DEV_BANKS;
  const banks = await call<{ name: string; code: string; active: boolean }[]>("/bank?country=nigeria&perPage=200");
  return banks.filter((b) => b.active).map((b) => ({ name: b.name, code: b.code }));
}

/** Looks up the name on a bank account, so organizers can check they typed the right number. */
export async function resolveAccount(accountNumber: string, bankCode: string): Promise<string> {
  if (!paystackEnabled()) return "TEST ACCOUNT NAME";
  const data = await call<{ account_name: string }>(
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
  );
  return data.account_name;
}

/** Creates (or updates) the organizer's Paystack subaccount. Returns its code. */
export async function upsertSubaccount(input: {
  existingCode?: string | null;
  businessName: string;
  bankCode: string;
  accountNumber: string;
  email: string;
}) {
  const body = JSON.stringify({
    business_name: input.businessName.slice(0, 100),
    settlement_bank: input.bankCode,
    account_number: input.accountNumber,
    // Overridden per sale by transaction_charge; this only applies if a sale doesn't set one.
    percentage_charge: 0,
    primary_contact_email: input.email,
  });
  const data = input.existingCode
    ? await call<{ subaccount_code: string }>(`/subaccount/${encodeURIComponent(input.existingCode)}`, { method: "PUT", body })
    : await call<{ subaccount_code: string }>("/subaccount", { method: "POST", body });
  return data.subaccount_code ?? input.existingCode!;
}

/** How far a webhook's signing time may be from ours (Paystack's recommendation), so old events can't be replayed. */
const SIGNATURE_TOLERANCE_SECONDS = 300;

const isHex128 = (s: string) => /^[0-9a-f]{128}$/.test(s);
const sameHmac = (expected: Buffer, hex: string) => isHex128(hex) && crypto.timingSafeEqual(expected, Buffer.from(hex, "hex"));

/**
 * Checks the `Paystack-Signature` header: `t=<unix seconds>,v1=<key id>:<hex>[,v1=...]`.
 * Each v1 is an HMAC-SHA512 of `${t}.${raw body}` keyed with the whole webhook signing secret
 * (whsec_..., prefix included). During a secret rotation an event carries two v1 values.
 */
export function verifySignedHeader(rawBody: Buffer, header: string | null, secrets: string[], now = Math.floor(Date.now() / 1000)) {
  if (!header || secrets.length === 0) return false;
  let t: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === "t") {
      if (t !== null || !/^[0-9]+$/.test(value)) return false;
      t = Number(value);
    } else if (key === "v1") {
      const j = value.indexOf(":");
      if (j !== -1) signatures.push(value.slice(j + 1));
    }
  }
  if (t === null || signatures.length === 0 || Math.abs(now - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  return secrets.some((secret) => {
    const expected = crypto.createHmac("sha512", secret).update(`${t}.`).update(rawBody).digest();
    return signatures.some((hex) => sameHmac(expected, hex));
  });
}

/** The older `x-paystack-signature` header: HMAC-SHA512 of the raw body with the secret key (no timestamp). */
export function verifyLegacyHeader(rawBody: Buffer, signature: string | null, secretKey: string | undefined) {
  if (!signature || !secretKey) return false;
  return sameHmac(crypto.createHmac("sha512", secretKey).update(rawBody).digest(), signature.trim().toLowerCase());
}

/**
 * True if a webhook really came from Paystack. Paystack signs events with the webhook signing secret
 * (PAYSTACK_WEBHOOK_SECRET, "whsec_...", from Developers > API configuration) in `Paystack-Signature`,
 * and, for as long as the account has a secret key, also in `x-paystack-signature`. Either one is enough.
 * PAYSTACK_WEBHOOK_SECRET may hold two secrets separated by a comma while rotating.
 */
export function isValidWebhook(rawBody: Buffer, headers: Headers) {
  const secrets = (process.env.PAYSTACK_WEBHOOK_SECRET ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    verifySignedHeader(rawBody, headers.get("paystack-signature"), secrets) ||
    verifyLegacyHeader(rawBody, headers.get("x-paystack-signature"), process.env.PAYSTACK_SECRET_KEY)
  );
}

/** A few banks so payout settings can be tried locally without a Paystack key. */
const DEV_BANKS: Bank[] = [
  { name: "Access Bank", code: "044" },
  { name: "First Bank of Nigeria", code: "011" },
  { name: "Guaranty Trust Bank", code: "058" },
  { name: "Kuda Bank", code: "50211" },
  { name: "Moniepoint MFB", code: "50515" },
  { name: "OPay Digital Services", code: "999992" },
  { name: "PalmPay", code: "999991" },
  { name: "United Bank For Africa", code: "033" },
  { name: "Wema Bank", code: "035" },
  { name: "Zenith Bank", code: "057" },
];
