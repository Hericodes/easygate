import { avenzEnabled, listAvenzBanks, resolveAvenzAccount, type Bank } from "./avenz";

export type { Bank };

/**
 * Nigerian banks and account-name checks for organizers' payout accounts. Answered by the Avenz Lab payment hub
 * (read-only lookups; it never moves money), or, in development without the hub, by a short offline list.
 */

/** Nigerian banks that can receive payouts. */
export async function listBanks(): Promise<Bank[]> {
  return avenzEnabled() ? listAvenzBanks() : DEV_BANKS;
}

/** The name on a bank account, so organizers can check they typed the right number; null when there's no such account. */
export async function resolveAccount(accountNumber: string, bankCode: string): Promise<string | null> {
  return avenzEnabled() ? resolveAvenzAccount(accountNumber, bankCode) : "TEST ACCOUNT NAME";
}

/** A few banks so payout settings can be tried locally without the hub. */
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
