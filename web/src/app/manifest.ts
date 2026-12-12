import type { MetadataRoute } from "next";

/** Makes Look4Event installable ("Add to Home Screen") so it opens full-screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Look4Event: OOU events and tickets",
    short_name: "Look4Event",
    description: "Discover OOU parties, concerts and programs and get your ticket in seconds.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#f5efe6",
    categories: ["entertainment", "events", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My tickets", url: "/tickets", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Explore events", url: "/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
