import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { guestRegistration } from "@/lib/guest-orders";
import { guestPagePath } from "@/lib/guest-tokens";
import { inviteByToken, myInviteRegistration } from "@/lib/guests";

/**
 * A private event's invite link, for the phone app: the same as /invite/:token on the website. Opening it doesn't
 * use it up, and anything wrong with the link gets the same answer.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, user] = await Promise.all([inviteByToken(token), getCurrentUser()]);
  if (!invite) return jsonError("This event is not available", 404);
  const event = invite.event;
  const [{ state, ticketTypes }, mine] = await Promise.all([guestRegistration(event, user), myInviteRegistration(invite, user)]);
  const used = invite.kind === "PERSONAL" && invite.status === "USED";
  return NextResponse.json(
    {
      event: {
        title: event.title,
        description: event.description,
        category: event.category,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        imageUrl: event.imageUrl,
        organizer: { name: event.organizer.name, avatarUrl: event.organizer.avatarUrl },
      },
      /** A personal link that someone has registered with; `guestPath` if that was the signed-in caller. */
      used,
      guestPath: mine ? guestPagePath(mine.id) : null,
      /** Who the invite was for, to fill in the form: only while there is one. */
      email: !used && state === "open" ? invite.email : null,
      needsAccount: event.guestsNeedAccount,
      state,
      ticketTypes,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
