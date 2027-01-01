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

/** The bits after "?" in a link. */
function queryOf(href: string) {
  const out: Record<string, string> = {};
  for (const pair of (href.split("#")[0].split("?")[1] ?? "").split("&")) {
    const [key, value = ""] = pair.split("=");
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
      // Badly written link: leave that bit out.
    }
  }
  return out;
}

/** The pages under /organizer/events/<id>/ that the app has too, by the same names. */
const EVENT_TOOLS = ["edit", "attendees", "guests", "access", "links", "materials", "promo", "staff", "settings", "guest-preview"];

const ADMIN_PAGES = ["events", "organizers", "users", "orders", "payouts", "support", "activity"];

/** The app's own screen for a page on the website, or null if the app doesn't have it. */
export function appScreen(href: string): Href | null {
  const path = (splitUrl(href)?.path ?? href.split(/[?#]/)[0]).replace(/(.)\/$/, "$1");
  const [, section, id, more, tool] = path.split("/");
  const { q, category, promo, code, ref } = queryOf(href);
  if (path === "/") return "/";
  if (path === "/events") return { pathname: "/explore", params: { ...(q ? { q } : {}), ...(category ? { category } : {}), at: String(Date.now()) } };
  if (path === "/guest") return "/find-events";
  if (path === "/organizers/apply") return "/host";
  if (path === "/organizer") return "/dashboard";
  if (path === "/organizer/scan") return "/scan";
  if (section === "invite" && id && !more) return { pathname: "/invite/[token]", params: { token: id } };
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
  if (section === "events" && id && !more) {
    return { pathname: "/event/[slug]", params: { slug: id, ...(promo ? { promo } : {}), ...(code ? { code } : {}), ...(ref ? { ref } : {}) } };
  }
  if (section === "admin" && !more) {
    const { status, role, kind } = queryOf(href);
    const tab = status ?? role ?? kind;
    if (!id) return "/admin";
    // The website calls the organizers page "applications".
    const page = id === "applications" ? "organizers" : id;
    if (ADMIN_PAGES.includes(page)) return { pathname: `/admin/${page}`, params: { ...(tab ? { tab } : {}), ...(q ? { q } : {}) } };
  }
  if (path === "/organizer/events/new") return "/manage/new";
  if (section === "organizer" && id === "events" && more) {
    if (!tool) return { pathname: "/manage/[id]", params: { id: more } };
    if (tool === "scan") return { pathname: "/scanner/[eventId]", params: { eventId: more } };
    if (EVENT_TOOLS.includes(tool)) return { pathname: `/manage/[id]/${tool}`, params: { id: more } };
  }
  return null;
}

/** A screen from appScreen() as a plain path: its [names] filled in, and anything else after "?". */
export function screenPath(screen: Href) {
  if (typeof screen === "string") return screen;
  const rest = { ...screen.params } as Record<string, string>;
  const path = screen.pathname.replace(/\[(\w+)\]/g, (_, name: string) => {
    const value = rest[name];
    delete rest[name];
    return value;
  });
  const query = new URLSearchParams(rest).toString();
  return query ? `${path}?${query}` : path;
}

/** Screens that exist only for signed-in people (the tabs explain themselves when signed out). */
export const needsLogin = (screen: Href) => {
  const name = typeof screen === "string" ? screen : screen.pathname;
  return /^\/(orders|notifications|earnings|delete-account|saved|scan$|ticket\/|scanner\/|manage|admin|bank-account)/.test(name);
};

/** Ways to reach someone on the number they gave. Nigerian numbers may be written 0803… or +234 803…. */
export const phoneLinks = (phone: string) => ({
  call: `tel:${phone.replace(/[^\d+]/g, "")}`,
  whatsApp: `https://wa.me/${phone.replace(/\D/g, "").replace(/^0/, "234")}`,
});

/** Website pages that work inside the app: they don't need the website's own login. */
export const opensInApp = (path: string) => /^\/(help|terms|privacy|refunds|about)\/?$/.test(path) || /^\/guest\/[^/]+\/?$/.test(path);
