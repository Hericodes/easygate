/**
 * The site's public address, used to build full links (e.g. share-preview pictures, emails).
 * APP_URL if set, otherwise Vercel's production domain, otherwise the local dev server.
 */
export function siteUrl() {
  const fromEnv = process.env.APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/** Business details shown on the Help, Terms, Privacy and Refund pages, and in emails. */
export const SITE = {
  name: "Look4Event",
  /** Where students and organizers write for help. Set SUPPORT_EMAIL in production. */
  supportEmail: process.env.SUPPORT_EMAIL?.trim() || "support@look4event.ng",
  /** Optional WhatsApp number for support, international format without +, e.g. 2348012345678. */
  supportWhatsApp: process.env.SUPPORT_WHATSAPP?.trim() || "",
  /** The business behind the site, for the legal pages. */
  legalName: process.env.LEGAL_NAME?.trim() || "Look4Event",
};

/**
 * Look4Event's share of each paid ticket, in percent (e.g. 5 for 5%). The buyer pays the ticket price;
 * the fee comes out of the organizer's earnings. 0 (the default) means organizers keep everything.
 */
export function platformFeePercent() {
  const n = Number(process.env.PLATFORM_FEE_PERCENT ?? 0);
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : 0;
}

/** The fee on an order of `amountKobo`, rounded to whole kobo. */
export function feeFor(amountKobo: number) {
  return Math.round((amountKobo * platformFeePercent()) / 100);
}
