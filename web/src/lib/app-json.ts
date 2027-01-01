import { isVerifiedOrganizer } from "./auth";
import { campusInfo } from "./campus";
import { DELETED_NAME } from "./deleted-account";

/**
 * What the phone app gets about events. Written out field by field, so review notes, fee payments and other
 * internal columns never leave the server by accident.
 */

type Seats = { priceKobo: number; quantity: number; sold: number; held: number };
type CardEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  campus: string;
  venue: string;
  startsAt: Date;
  endsAt: Date | null;
  imageUrl: string | null;
  access: string;
  maxPerUser: number;
  cancelledAt: Date | null;
  cancelReason: string | null;
  organizerId: string;
};

const seats = (t: Seats): Seats => ({ priceKobo: t.priceKobo, quantity: t.quantity, sold: t.sold, held: t.held });

const base = (e: CardEvent) => ({
  id: e.id,
  slug: e.slug,
  title: e.title,
  category: e.category,
  campus: e.campus,
  venue: e.venue,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  imageUrl: e.imageUrl,
  access: e.access,
  maxPerUser: e.maxPerUser,
  cancelledAt: e.cancelledAt,
  cancelReason: e.cancelReason,
  organizerId: e.organizerId,
});

/** An event in a list. */
export const eventCardJson = (e: CardEvent & { ticketTypes: Seats[] }) => ({ ...base(e), ticketTypes: e.ticketTypes.map(seats) });

/** An event's own page (see cachedEventPage). */
export const eventPageJson = (
  e: CardEvent & {
    description: string;
    guestsNeedAccount: boolean;
    registrationClosesAt: Date | null;
    ticketTypes: (Seats & { id: string; name: string; eventId: string })[];
    organizer: { id: string; name: string; avatarUrl: string | null; role: string; organizerVerifiedAt: Date | null; _count: { followers: number } };
  },
) => ({
  ...base(e),
  description: e.description,
  campusName: campusInfo(e.campus).name,
  guestsNeedAccount: e.guestsNeedAccount,
  registrationClosesAt: e.registrationClosesAt,
  ticketTypes: e.ticketTypes.map((t) => ({ id: t.id, name: t.name, eventId: t.eventId, ...seats(t) })),
  organizer: {
    id: e.organizer.id,
    name: e.organizer.name,
    avatarUrl: e.organizer.avatarUrl,
    verified: isVerifiedOrganizer(e.organizer),
    followers: e.organizer._count.followers,
    /** They deleted their account: there's no page to open. */
    closed: e.organizer.name === DELETED_NAME,
  },
});
