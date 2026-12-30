import { registrationByToken } from "@/lib/guests";
import { icsFile } from "@/lib/calendar";
import { siteUrl } from "@/lib/site";
import { guestPagePath } from "@/lib/guest-tokens";

/** The guest's event as an .ics file. Links to the guest page, never to the meeting itself, so removing a guest still works. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const reg = await registrationByToken(token);
  if (!reg) return new Response("This event is not available", { status: 404, headers: { "Cache-Control": "no-store" } });
  const url = siteUrl() + guestPagePath(reg.id);
  const ics = icsFile({
    uid: reg.id,
    title: reg.event.title,
    startsAt: reg.event.startsAt,
    endsAt: reg.event.endsAt,
    url,
    details: `Join from your guest page: ${url}`,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${reg.event.slug}.ics"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
