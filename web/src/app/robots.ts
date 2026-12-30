import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/** Search engines may index events and public pages, but not accounts, dashboards, tickets or the API. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/admin", "/organizer", "/account", "/tickets", "/checkout", "/saved", "/notifications", "/go/", "/campus", "/reset-password", "/verify-email", "/invite/", "/guest"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
