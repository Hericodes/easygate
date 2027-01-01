/**
 * Look4Event's prices. Plain constants (no environment settings) so the website, the server and the
 * mobile app always show the same numbers. Change them here.
 */

/** Service fee the buyer pays on top of each paid ticket. The organizer keeps the full ticket price. */
export const SERVICE_FEE_PERCENT = 7;

/** What an organizer pays to submit a public event where every ticket is free (proves a real payer behind it). */
export const FREE_EVENT_FEE_KOBO = 500_00;

/**
 * What an organizer pays to host a free private or code-only (online) event, by its guest limit. Bigger
 * events send more emails, so they pay more. Paid events pay nothing up front: they earn through the service fee.
 */
export const ONLINE_EVENT_FEE_TIERS = [
  { upTo: 50, feeKobo: 100_00 },
  { upTo: 300, feeKobo: 500_00 },
  { upTo: Infinity, feeKobo: 1_000_00 },
] as const;

/** What organizers are told: a withdrawal reaches their bank within this many hours. */
export const PAYOUT_PROMISE_HOURS = 48;

/** The smallest withdrawal an organizer can make (Look4Event pays the transfer fee). */
export const MIN_WITHDRAWAL_KOBO = 1_000_00;

/**
 * Verified organizers can withdraw this share of an upcoming event's ticket money as tickets sell;
 * the rest unlocks when the event ends (a cushion for refunds if it's cancelled).
 * Unverified organizers wait for the event to end for all of it.
 */
export const EARLY_RELEASE_PERCENT = 70;

/** The part of an upcoming event's money a verified organizer can withdraw before it ends. */
export const earlyRelease = (upcomingKobo: number) => Math.floor((Math.max(0, upcomingKobo) * EARLY_RELEASE_PERCENT) / 100);

/** The service fee on one ticket, rounded to whole naira. Free tickets have no fee. */
export function ticketFee(priceKobo: number) {
  if (priceKobo <= 0) return 0;
  return Math.round((priceKobo * SERVICE_FEE_PERCENT) / 100 / 100) * 100;
}

/** What a buyer pays for one ticket: the organizer's price plus the service fee. */
export const buyerPrice = (priceKobo: number) => priceKobo + ticketFee(priceKobo);

/** True when every ticket type is free, so the event needs the activation payment. */
export const isAllFree = (ticketTypes: readonly { priceKobo: number }[]) =>
  ticketTypes.length > 0 && ticketTypes.every((t) => t.priceKobo === 0);

/** Every seat across an event's ticket types: the guest limit of a private or code-only event. */
export const guestLimit = (ticketTypes: readonly { quantity: number }[]) => ticketTypes.reduce((n, t) => n + t.quantity, 0);

/** The fee tier for a free online event with this many guests. */
export const onlineFeeTier = (guests: number) => ONLINE_EVENT_FEE_TIERS.find((t) => guests <= t.upTo)!;

/**
 * What an organizer must pay in total to host the event: N500 for a free public event, the guest-limit tier for
 * a free private or code-only one, nothing when some tickets cost money.
 */
export function hostingFeeKobo(access: string, ticketTypes: readonly { priceKobo: number; quantity: number }[]) {
  if (!isAllFree(ticketTypes)) return 0;
  if (access === "PUBLIC") return FREE_EVENT_FEE_KOBO;
  return onlineFeeTier(guestLimit(ticketTypes)).feeKobo;
}
