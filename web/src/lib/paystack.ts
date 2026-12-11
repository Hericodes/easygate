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

/** Paystack signs webhook bodies with HMAC-SHA512 of the secret key. */
export function isValidWebhookSignature(rawBody: string, signature: string | null) {
  if (!signature || !process.env.PAYSTACK_SECRET_KEY) return false;
  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(hash);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
