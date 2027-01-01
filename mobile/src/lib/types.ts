import type { Verification } from "./organizer-types";

/**
 * Shapes returned by the Look4Event API (see web/src/app/api/**). Dates arrive as ISO strings.
 */

export type Role = "STUDENT" | "ORGANIZER" | "ADMIN" | "SUPER_ADMIN";

/** From GET /api/auth/me. Login and signup return a smaller version (see AuthUser). */
export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  campus?: string | null;
  phone?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  emailVerifiedAt?: string | null;
  organizerVerifiedAt?: string | null;
  /** False for accounts that only use "Continue with Google" so far. */
  hasPassword?: boolean;
  googleLinked?: boolean;
};

export type AuthUser = { id: string; name: string; email: string; role: Role; emailVerified: boolean };

export type SeatCounts = { priceKobo: number; quantity: number; sold: number; held: number };

export type TicketType = SeatCounts & { id: string; name: string; eventId: string };

type EventBase = {
  id: string;
  slug: string;
  title: string;
  category: string;
  campus: string;
  venue: string;
  startsAt: string;
  endsAt: string | null;
  imageUrl: string | null;
  access: "PUBLIC" | "CODE" | "PRIVATE";
  maxPerUser: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  organizerId: string;
};

/** An event in a list (GET /api/home, /api/events, /api/saved, /api/organizers/:id). */
export type EventSummary = EventBase & { ticketTypes: SeatCounts[] };

export type Campus = { code: string; name: string; short: string; town: string };

/** GET /api/home */
export type HomePage = {
  campus: Campus;
  campuses: Campus[];
  /** The week's most popular events, topped up with later ones. */
  top: (EventSummary & { going: number; thisWeek: boolean })[];
  events: EventSummary[];
  total: number;
};

export type EventDetail = EventBase & {
  description: string;
  campusName: string;
  guestsNeedAccount: boolean;
  registrationClosesAt: string | null;
  ticketTypes: TicketType[];
  organizer: { id: string; name: string; avatarUrl: string | null; verified: boolean; followers: number; closed: boolean };
};

/** Whether guests can register for a private or code-only event, and the places left. */
export type RegistrationState = "open" | "closed" | "full" | "cancelled" | "ended";
export type GuestTicketType = { id: string; name: string; priceKobo: number; left: number };

/** What someone has for one event: tickets, or the guest page of a private or code-only event. */
export type FoundTicket = { code: string; typeName: string; status: "valid" | "used" | "refunded"; qr?: string };
export type FoundItems = { tickets: FoundTicket[]; guestPath: string | null };

/** GET /api/events/:slug. `saved` and `following` are false when signed out. */
export type EventResponse = {
  event: EventDetail;
  saved: boolean;
  following: boolean;
  /** You organize it, or you're an admin. */
  canManage: boolean;
  /** Not public yet (only its organizer and admins can open it). */
  review: { status: "PENDING" | "REJECTED" | "UNPAID"; note: string | null } | null;
  mine: FoundItems | null;
  registration: { state: RegistrationState; ticketTypes: GuestTicketType[] } | null;
};

/** GET /api/invites/:token */
export type InvitePage = {
  event: {
    title: string;
    description: string;
    category: string;
    startsAt: string;
    endsAt: string | null;
    imageUrl: string | null;
    organizer: { name: string; avatarUrl: string | null };
  };
  used: boolean;
  guestPath: string | null;
  email: string | null;
  needsAccount: boolean;
  state: RegistrationState;
  ticketTypes: GuestTicketType[];
};

/** POST /api/register: a guest page to open, a payment to make, or "check your email". */
export type RegisterResult = { guestPath?: string; payUrl?: string; reference?: string; checkEmail?: boolean; email?: string };

/** GET /api/organizers/:id */
export type OrganizerPage = {
  organizer: {
    id: string;
    name: string;
    orgName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    verified: boolean;
    since: string;
    followers: number;
    hosted: number;
  };
  events: EventSummary[];
  following: boolean;
};

export type EventsPage = { events: EventSummary[]; nextCursor: string | null; total: number };

export type Organizer = { id: string; name: string; avatarUrl: string | null };

export type SavedResponse = { events: EventSummary[]; following: Organizer[] };

export type OrderStatus = "PENDING" | "PAID" | "FAILED" | "EXPIRED" | "REFUND_PENDING" | "REFUNDED";

/** POST /api/orders */
export type CreateOrderResponse = { redirectUrl: string; reference: string };

/** POST /api/orders/quote: the price with an organizer's promo code (the order checks the code again). */
export type OrderQuote = { code: string; label: string; subtotalKobo: number; discountKobo: number; feeKobo: number; amountKobo: number };

/** GET /api/orders/:reference */
export type OrderStatusResponse = {
  order: {
    reference: string;
    status: OrderStatus;
    quantity: number;
    amountKobo: number;
    refundReason: string | null;
    expiresAt: string | null;
    event: { title: string; slug: string };
    tickets: { code: string; voidedAt: string | null }[];
    /** A paid place at a private or code-only event: the guest page, instead of tickets. */
    guestPath?: string | null;
  };
};

type RefundAskStatus = "PENDING" | "APPROVED" | "DECLINED" | null;

/** One line of GET /api/transactions. `direction` says which way money moved. */
export type Transaction = {
  id: string;
  at: string;
  kind: "payment" | "free" | "not_completed" | "refund_started" | "refunded" | "refund_asked" | "refund_declined" | "sent" | "received";
  title: string;
  detail: string;
  amountKobo: number;
  direction: "out" | "in" | "none";
  /** `hidden`: a private event, which has no public page. */
  event: { title: string; slug: string; hidden?: boolean };
  reference?: string;
  /** Where the order stands now. */
  order: { status: OrderStatus; refundAskStatus: RefundAskStatus; canAskForRefund: boolean } | null;
};

export type TransactionsPage = {
  transactions: Transaction[];
  summary: { totalSpentKobo: number; ticketsBought: number; eventsAttended: number; refundedKobo: number };
};

/** GET /api/account */
export type AccountOverview = {
  joinedAt: string;
  stats: { ticketsBought: number; upcoming: number; eventsAttended: number; totalSpentKobo: number };
  nextTicket: {
    code: string;
    ticketType: { name: string };
    event: { title: string; venue: string; startsAt: string; category: string; imageUrl: string | null };
  } | null;
  /** Events created (organizers). */
  hosted: number;
  applicationPending: boolean;
  savedCount: number;
  /** Events to scan for as door staff. */
  doorDuty: number;
};

/** GET /api/tickets */
export type Ticket = {
  id: string;
  code: string;
  checkedInAt: string | null;
  voidedAt: string | null;
  createdAt: string;
  eventId: string;
  orderId: string;
  event: {
    title: string;
    slug: string;
    venue: string;
    campus: string;
    startsAt: string;
    endsAt: string | null;
    cancelledAt: string | null;
    category: string;
    /** Missing on tickets saved by an older version of the app. */
    imageUrl?: string | null;
  };
  ticketType: { name: string };
  /** QR code as a PNG data URL. */
  qr: string;
};

/** GET /api/tickets/:code: the ticket, or who it was sent to. */
export type TicketPage = {
  ticket?: Omit<Ticket, "id" | "eventId" | "orderId"> & {
    holder: string;
    valid: boolean;
    refundReason: string | null;
    /** Only for the person who bought it. */
    order: {
      reference: string;
      quantity: number;
      amountKobo: number;
      refundAskStatus: RefundAskStatus;
      refundAskNote: string | null;
      canAskForRefund: boolean;
    } | null;
  };
  sent?: { to: string; title: string };
};

/** PATCH /api/account */
export type AccountUpdate = { name: string; email: string; phone?: string; bio?: string };
export type AccountResponse = {
  user: User & { phone: string | null; bio: string | null };
};

/** GET /api/account/delete: what has to happen first, what would be lost, and how to confirm it's you. */
export type DeletionCheck = {
  method: "password" | "code";
  /** Partly hidden. */
  email: string;
  blockers: { text: string; href: string; label: string }[];
  warnings: string[];
};

/** GET /api/scan/events */
export type ScanEvent = {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
  imageUrl: string | null;
  role: "owner" | "staff";
};

export type CheckinResultKind = "VALID" | "ALREADY_USED" | "WRONG_EVENT" | "NOT_FOUND" | "VOID";

/** POST /api/checkin (and each item of /api/checkin/sync's results). */
export type CheckinResult = {
  result: CheckinResultKind;
  code: string;
  holder?: string;
  ticketType?: string;
  checkedInAt?: string | null;
  reason?: string;
  /** Set by the app when the decision came from the saved guest list. */
  offline?: boolean;
};

/** GET /api/organizer/events/:id/guests. `h` is the SHA-256 hex of the upper-cased code. */
export type GuestList = {
  eventId: string;
  generatedAt: string;
  tickets: { h: string; holder: string; type: string; checkedInAt: string | null; void: boolean }[];
  moved: string[];
};

/** A private or code-only (online) event you're registered for. It opens your guest page in the browser. */
export type GuestEvent = {
  registrationId: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  organizerName: string;
  category?: string;
  imageUrl?: string | null;
  cancelled: boolean;
  ended: boolean;
  guestUrl: string;
};

/** GET /api/notifications. `href` is a path on the website. */
export type AppNotification = {
  id: string;
  kind: "reminder" | "payment" | "organizer" | "admin" | "sales";
  title: string;
  body: string;
  href: string;
  at: string;
};

export type Withdrawal = {
  id: string;
  amountKobo: number;
  /** MANUAL: recorded by an admin without a request. */
  kind: "WITHDRAWAL" | "MANUAL";
  status: "PENDING" | "SUCCESS" | "FAILED" | "REVERSED";
  note: string | null;
  reference: string | null;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
};

/** GET /api/organizer/withdrawals (organizers only). */
export type Earnings = {
  balance: {
    verified: boolean;
    earnedKobo: number;
    splitKobo: number;
    lockedKobo: number;
    paidOutKobo: number;
    pendingKobo: number;
    balanceKobo: number;
    availableKobo: number;
  };
  withdrawals: Withdrawal[];
  minimumKobo: number;
  earlyPercent: number;
  promiseHours: number;
  account: { bankName: string; last4: string; accountName: string } | null;
  /** The withdrawal PIN: whether there is one, and whether creating it asks for the account password. */
  pin: { set: boolean; needsPassword: boolean };
  byEvent: EventEarning[];
  verification: Verification;
};

/** What one event has earned so far. */
export type EventEarning = { id: string; title: string; startsAt: string; endsAt: string | null; tickets: number; earnedKobo: number; ended: boolean };
