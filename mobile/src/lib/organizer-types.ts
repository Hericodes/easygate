/** Shapes the organizer endpoints return (web/src/app/api/organizer/**). Dates arrive as ISO strings. */
import type { RegistrationState } from "./types";

/** Who can come: everyone, people with a code, or people with an invite link. The last two are online events. */
export type Access = "PUBLIC" | "CODE" | "PRIVATE";
export type LinkMode = "PERSONAL" | "SHARED";
export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED" | "UNPAID";

/** What an organizer who isn't verified yet has done about it. Null once they're verified (admins always are). */
export type Verification = { requested: boolean; hasBankAccount: boolean } | null;

export type DashboardEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  venue: string;
  startsAt: string;
  endsAt: string | null;
  imageUrl: string | null;
  access: Access;
  status: ReviewStatus;
  reviewNote: string | null;
  cancelledAt: string | null;
  sold: number;
  capacity: number;
  earnedKobo: number;
  soldThisWeek: number;
  /** What's due before an unpaid event goes live or to review. */
  hostingFeeKobo: number;
  ticketTypes: { priceKobo: number }[];
};

/** GET /api/organizer/dashboard */
export type Dashboard = {
  verification: Verification;
  upcoming: DashboardEvent[];
  review: DashboardEvent[];
  past: DashboardEvent[];
  balance: { availableKobo: number; earnedKobo: number; lockedKobo: number };
  week: { tickets: number; earnedKobo: number };
  canWithdraw: boolean;
};

export type SalesDay = { day: string; label: string; tickets: number; revenueKobo: number };

/** GET /api/organizer/events/:id/overview */
export type EventOverview = {
  event: {
    id: string;
    slug: string;
    title: string;
    category: string;
    campus: string;
    venue: string;
    startsAt: string;
    endsAt: string | null;
    imageUrl: string | null;
    access: Access;
    linkMode: LinkMode | null;
    status: ReviewStatus;
    reviewNote: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    registrationClosesAt: string | null;
    ticketTypes: { id: string; name: string; priceKobo: number; buyerPriceKobo: number; quantity: number; sold: number; held: number }[];
  };
  ended: boolean;
  /** Paying the hosting fee puts it live at once (otherwise an admin reviews it first). */
  liveAfterFee: boolean;
  feeDueKobo: number;
  guestLimit: number;
  registration: RegistrationState;
  hasPaidTickets: boolean;
  tickets: number;
  checkedIn: number;
  paidOrders: number;
  grossKobo: number;
  earningsKobo: number;
  refunds: number;
  days: SalesDay[];
  staff: number;
  links: number;
  fromLinks: number;
  activePromoCodes: number;
  guests: number;
  invitesOut: number;
  activeCodes: number;
  materials: number;
};

/** GET /api/organizer/events/:id, for the edit form. */
export type EventToEdit = {
  event: {
    id: string;
    title: string;
    description: string;
    category: string;
    campus: string;
    venue: string;
    startsAt: string;
    endsAt: string | null;
    imageUrl: string | null;
    maxPerUser: number;
    access: Access;
    linkMode: LinkMode | null;
    registrationClosesAt: string | null;
    guestsNeedAccount: boolean;
    status: ReviewStatus;
    ticketTypes: { id: string; name: string; priceKobo: number; quantity: number; sold: number; held: number }[];
  };
  edit: {
    locked: "cancelled" | "ended" | null;
    autoApprove: boolean;
    noFee: boolean;
    feeExempt: boolean;
    feePaidKobo: number;
    meetingUrl: string;
    guests: number;
  };
};

/** What POST /api/events and PATCH /api/organizer/events/:id take. */
export type EventInput = {
  title: string;
  description: string;
  category: string;
  campus?: string;
  venue: string;
  startsAt: string;
  endsAt: string;
  imageUrl: string;
  maxPerUser?: number;
  ticketTypes: { id?: string; name: string; priceNaira: string; quantity: string }[];
  access: Access;
  linkMode: LinkMode | null;
  meetingUrl: string | null;
  registrationClosesAt: string | null;
  guestsNeedAccount: boolean;
};

/** An edit that needs a bigger hosting fee than was paid: what the event becomes, and the difference. */
export type FeeTopUp = { access: Access; guests: number; amountKobo: number };

/** GET /api/organizer/fees/:reference */
export type HostingFee = {
  reference: string;
  status: "PENDING" | "PAID" | "FAILED";
  amountKobo: number;
  event: { id: string; title: string; status: ReviewStatus; access: Access };
};

export type Attendee = { id: string; code: string; name: string; email: string; ticketType: string; checkedIn: boolean; voided: boolean };
export type Attendees = { tickets: Attendee[]; valid: number; checkedIn: number };

export type TrackedLink = { id: string; code: string; label: string; clicks: number; url: string; orders: number; tickets: number; revenueKobo: number };

export type PromoCode = {
  id: string;
  code: string;
  percentOff: number | null;
  amountOffKobo: number | null;
  maxUses: number | null;
  endsAt: string | null;
  active: boolean;
  used: number;
  discountGivenKobo: number;
  /** Empty = every paid ticket. */
  ticketTypeIds: string[];
};

export type DoorStaff = { id: string; user: { id: string; name: string; email: string } };

export type Guest = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: "CONFIRMED" | "REMOVED";
  createdAt: string;
  /** How they got in: an invite, the shared link or a code. */
  via: string;
  ticket: string;
  paidKobo: number;
};

export type GuestEmails = {
  sent: number;
  waiting: number;
  failed: number;
  problems: { id: string; label: string; guestName: string; guestEmail: string; status: "FAILED" | "RETRYING"; attempts: number; error: string | null; at: string }[];
  lastMaterialsEmailAt: string | null;
};

export type Invite = { id: string; email: string; status: "ACTIVE" | "USED" | "CANCELLED"; sentAt: string | null; createdAt: string; link: string; registered: boolean };
export type SharedLink = { id: string; link: string; on: boolean } | null;
export type AccessCode = { id: string; code: string; maxUses: number | null; endsAt: string | null; active: boolean; used: number };
/** GET and POST /api/organizer/events/:id/access: one of these, by the kind of event. Links are paths on the website. */
export type AccessState = { invites?: Invite[]; shared?: SharedLink; codes?: AccessCode[]; added?: number; skipped?: number };

export type MaterialKind = "FILE" | "LINK" | "NOTE";
export type Release = "NOW" | "AT" | "AFTER_END";
export type Material = {
  id: string;
  kind: MaterialKind;
  title: string;
  note: string | null;
  url: string | null;
  text: string | null;
  fileName: string | null;
  fileLabel: string | null;
  release: Release;
  releaseAt: string | null;
  released: boolean;
  /** When it opens, in words. */
  opens: string;
};
export type Materials = { items: Material[]; filesEnabled: boolean; maxBytes: number };
export type MaterialInput = {
  kind: MaterialKind;
  title: string;
  note: string | null;
  url: string | null;
  text: string | null;
  filePath?: string;
  fileName?: string;
  release: Release;
  releaseAt: string | null;
};

/** GET /api/organizer/events/:id/guest-preview */
export type GuestPreview = {
  event: { title: string; description: string; category: string; imageUrl: string | null; startsAt: string; endsAt: string | null; cancelReason: string | null };
  guest: { name: string; email: string };
  organizer: { name: string; avatarUrl: string | null };
  state: "upcoming" | "ended" | "cancelled";
  meetingUrl: string | null;
  calendarUrl: string;
  /** Contents only come with what's open now. */
  materials: { id: string; kind: MaterialKind; title: string; note: string | null; released: boolean; opens: string; url?: string; text?: string; fileLabel?: string }[];
};

export type Bank = { name: string; code: string };
export type PayoutAccount = { bankCode: string; bankName: string; accountNumber: string; accountName: string };
