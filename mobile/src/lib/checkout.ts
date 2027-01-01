/**
 * Checkout addresses from orders made since the app was opened, by order reference. They're kept here rather than in
 * the payment screen's link, so a link from outside can never open someone else's page as if it were our checkout.
 */
const urls = new Map<string, string>();

export const rememberCheckout = (reference: string, url: string) => void urls.set(reference, url);
export const checkoutUrl = (reference: string) => urls.get(reference) ?? null;
