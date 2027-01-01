import { rememberCheckout } from "./checkout";
import { absoluteUrl } from "./config";
import { organizerApi } from "./organizer-api";
import type { Access, FeeTopUp } from "./organizer-types";

/** What organizers pay to host free events. Must match web/src/lib/pricing.ts: the server charges these amounts. */
export const FREE_EVENT_FEE_KOBO = 500_00;
export const ONLINE_FEE_TIERS = [
  { upTo: 50, feeKobo: 100_00 },
  { upTo: 300, feeKobo: 500_00 },
  { upTo: Infinity, feeKobo: 1_000_00 },
] as const;

/** The fee for a free private or code-only event with this many guests. */
export const onlineFeeTier = (guests: number) => ONLINE_FEE_TIERS.find((t) => guests <= t.upTo)!;

/** What's still to pay for an event as the form has it: free public events ₦500, free online ones by their guest limit. */
export function feeDueKobo({
  access,
  free,
  guests,
  noFee,
  feeExempt,
  feePaidKobo,
}: {
  access: Access;
  free: boolean;
  guests: number;
  noFee: boolean;
  feeExempt: boolean;
  feePaidKobo: number;
}) {
  if (noFee || !free) return 0;
  if (access === "PUBLIC") return feeExempt ? 0 : FREE_EVENT_FEE_KOBO;
  return Math.max(0, onlineFeeTier(Math.max(1, guests)).feeKobo - feePaidKobo);
}

/** Hosting-fee payments, as opposed to ticket orders. */
export const isFeeReference = (reference: string) => reference.startsWith("L4E_ACT_");

/** Starts paying an event's hosting fee. Returns the reference to open the payment screen with. */
export async function startFeePayment(eventId: string, topUp?: FeeTopUp) {
  const { redirectUrl, reference } = await organizerApi.payFee(eventId, topUp);
  rememberCheckout(reference, absoluteUrl(redirectUrl)!);
  return reference;
}
