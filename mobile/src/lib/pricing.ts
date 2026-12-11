/**
 * Look4Event's buyer service fee. Must match web/src/lib/pricing.ts: the server charges this amount,
 * so the app has to show the same number.
 */
export const SERVICE_FEE_PERCENT = 7;

/** The service fee on one ticket, rounded to whole naira. Free tickets have no fee. */
export function ticketFee(priceKobo: number) {
  if (priceKobo <= 0) return 0;
  return Math.round((priceKobo * SERVICE_FEE_PERCENT) / 100 / 100) * 100;
}

/** What a buyer pays for one ticket: the organizer's price plus the service fee. */
export const buyerPrice = (priceKobo: number) => priceKobo + ticketFee(priceKobo);
