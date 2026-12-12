import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { countUnread, SEEN_COOKIE } from "@/lib/notifications";
import BottomNavigation from "@/components/BottomNavigation";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import RegisterServiceWorker from "@/components/RegisterServiceWorker";
import { siteUrl } from "@/lib/site";
import { currentSeason } from "@/lib/season";
import { Snowfall } from "@/components/Festive";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["SOFT", "opsz"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Look4Event: OOU events and tickets",
  description: "Discover parties, concerts and programs at Olabisi Onabanjo University and get your ticket in seconds.",
  openGraph: { type: "website", siteName: "Look4Event", locale: "en_NG" },
  twitter: { card: "summary_large_image" },
  applicationName: "Look4Event",
  appleWebApp: { capable: true, title: "Look4Event", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f5efe6",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const seenAt = Number((await cookies()).get(SEEN_COOKIE)?.value) || 0;
  const unread = user ? await countUnread(user, seenAt) : 0;
  // Detty December dresses the whole site (snow, fairy lights, candy-cane frames); off again after 6 January.
  const christmas = currentSeason()?.key === "detty-december";

  return (
    <html lang="en" data-scroll-behavior="smooth" data-season={christmas ? "christmas" : undefined}>
      <body className={`${geist.variable} ${fraunces.variable} ${geistMono.variable} font-sans antialiased`}>
        {christmas && <Snowfall />}
        <Header user={user} unread={unread} />
        <main className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:pt-6">{children}</main>
        <Footer />
        <BottomNavigation loggedIn={Boolean(user)} organizer={isOrganizer(user)} />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
