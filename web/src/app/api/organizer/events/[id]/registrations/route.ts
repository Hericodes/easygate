import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { enforce } from "@/lib/rate-limit";
import { guestsCsv, listGuests, removeGuest, resendGuestLink } from "@/lib/event-access";
import { audit } from "@/lib/audit";

async function load(id: string) {
  const user = await getCurrentUser();
  const event = await loadManagedEvent(id, user);
  if (event.access === "PUBLIC") throw new UserError("This is a public event; see its attendees instead", 400);
  return { user: user!, event };
}

/** The guest list of a private or code-only event. ?format=csv downloads it. Organizer or admin only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { event } = await load(id);
    const guests = await listGuests(id);
    if (new URL(req.url).searchParams.get("format") === "csv") {
      return new Response(guestsCsv(guests), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${event.slug}-guests.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    return NextResponse.json({ guests }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}

const body = z.object({ action: z.enum(["remove", "resend"]), registrationId: z.string().max(40) });

/** Remove a guest (their guest page stops working at once) or email them their guest link again. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, event } = await load(id);
    const { action, registrationId } = body.parse(await req.json());
    if (action === "remove") {
      await removeGuest(id, registrationId);
      await audit({ actorId: user.id, action: "GUEST_REMOVED", targetType: "EVENT", targetId: id, summary: `Removed a guest from ${event.title}`, detail: { registrationId } });
    } else {
      await enforce(`guest-link-resend:${user.id}`, 60, 3600, "Too many resends. Try again later.");
      await resendGuestLink(id, registrationId);
    }
    return NextResponse.json({ guests: await listGuests(id) });
  } catch (err) {
    return handleError(err);
  }
}
