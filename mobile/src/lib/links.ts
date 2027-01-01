import type { Href } from "expo-router";
import { API_URL } from "./config";

/** The host and path of a web address, or null for anything else. (The host keeps any "user@" part, so tricks don't match.) */
export function splitUrl(url: string): { host: string; path: string } | null {
  const m = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(url);
  return m ? { host: m[1].toLowerCase(), path: m[2] || "/" } : null;
}

const bare = (host: string) => host.replace(/^www\./, "");
const OUR_HOST = bare(splitUrl(API_URL)?.host ?? "");

/** Whether a web address is on the Look4Event website. */
export const isOurSite = (url: string) => {
  const host = splitUrl(url)?.host;
  return host !== undefined && bare(host) === OUR_HOST;
};

/** The page the checkout returns to after paying, cancelling or failing (web/src/app/api/payments/verify). */
export const isPaymentReturn = (url: string) => isOurSite(url) && splitUrl(url)?.path === "/api/payments/verify";

/** The app's own screen for a page on the website, or null if the app doesn't have it. */
export function appScreen(href: string): Href | null {
  const path = (splitUrl(href)?.path ?? href.split(/[?#]/)[0]).replace(/(.)\/$/, "$1");
  const [, section, id, more] = path.split("/");
  if (path === "/" || path === "/events") return "/";
  if (path === "/tickets" || path === "/tickets/next") return "/tickets";
  if (path === "/tickets/history") return "/orders";
  if (path === "/saved") return "/saved";
  if (path === "/account") return "/profile";
  if (path === "/notifications") return "/notifications";
  if (path === "/organizer/payouts") return "/earnings";
  if (path === "/delete-account") return "/delete-account";
  if (path === "/login") return "/login";
  if (path === "/signup") return "/signup";
  if (section === "organizers" && id && id !== "apply" && !more) return { pathname: "/organizer/[id]", params: { id } };
  if (section === "tickets" && id && !more) return { pathname: "/ticket/[code]", params: { code: id } };
  if (section === "events" && id && !more) return { pathname: "/event/[slug]", params: { slug: id } };
  if (section === "organizer" && id === "events" && more && path.endsWith("/scan")) {
    return { pathname: "/scanner/[eventId]", params: { eventId: more } };
  }
  return null;
}

/** Screens that exist only for signed-in people (the tabs explain themselves when signed out). */
export const needsLogin = (screen: Href) => {
  const name = typeof screen === "string" ? screen : screen.pathname;
  return /^\/(orders|notifications|earnings|delete-account|ticket\/|scanner\/)/.test(name);
};

/** Website pages that work inside the app: they don't need the website's own login. */
export const opensInApp = (path: string) => /^\/(help|terms|privacy|refunds|about)\/?$/.test(path) || /^\/guest\/[^/]+\/?$/.test(path);
