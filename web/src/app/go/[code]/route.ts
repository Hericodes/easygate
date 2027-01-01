import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { REF_COOKIE, writeRefCookie } from "@/lib/tracking";

/**
 * Tracking link: counts the click, remembers which link it was (7 days) and opens the event.
 * Organizers share these instead of the plain event link to see which channel brings buyers.
 * The code also goes in the address: if the phone opens the event in the app instead, the app has no cookie to read.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const origin = new URL(req.url).origin;
  const link = await prisma.trackingLink.findUnique({
    where: { code: code.toLowerCase() },
    select: { id: true, code: true, eventId: true, event: { select: { slug: true } } },
  });
  if (!link) return NextResponse.redirect(new URL("/events", origin));

  // Link-preview robots (WhatsApp, X…) fetch the link too; don't count them as people.
  const ua = req.headers.get("user-agent") ?? "";
  if (!/bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord/i.test(ua)) {
    await prisma.trackingLink.update({ where: { id: link.id }, data: { clicks: { increment: 1 } } });
  }
  const res = NextResponse.redirect(new URL(`/events/${link.event.slug}?ref=${link.code}`, origin));
  res.cookies.set(REF_COOKIE, writeRefCookie((await cookies()).get(REF_COOKIE)?.value, link.eventId, link.code), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return res;
}
