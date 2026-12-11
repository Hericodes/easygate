/**
 * Look4Event's prices. Plain constants (no environment settings) so the website, the server and the
 * mobile app always show the same numbers. Change them here.
 */

/** Service fee the buyer pays on top of each paid ticket. The organizer keeps the full ticket price. */
export const SERVICE_FEE_PERCENT = 7;

/** What an organizer pays to submit an event where every ticket is free (proves a real payer behind it). */
export const FREE_EVENT_FEE_KOBO = 500_00;

/** What organizers are told: a withdrawal reaches their bank within this many hours. */
export const PAYOUT_PROMISE_HOURS = 48;

/** The smallest withdrawal an organizer can make (Look4Event pays the transfer fee). */
export const MIN_WITHDRAWAL_KOBO = 1_000_00;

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
