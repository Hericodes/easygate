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
};

export type AuthUser = { id: string; name: string; email: string; role: Role; emailVerified: boolean };

export type SeatCounts = { priceKobo: number; quantity: number; sold: number; held: number };

export type TicketType = SeatCounts & { id: string; name: string; eventId: string };

type EventBase = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  campus: string;
  venue: string;
  startsAt: string;
  endsAt: string | null;
  imageUrl: string | null;
  maxPerUser: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  organizerId: string;
};

/** An event in a list (GET /api/events, GET /api/saved). */
export type EventSummary = EventBase & { ticketTypes: SeatCounts[] };

/** GET /api/events/:slug */
export type EventDetail = EventBase & { ticketTypes: TicketType[]; organizer: { name: string } };

/** GET /api/events/:slug. `saved` and `following` are false when signed out. */
export type EventResponse = { event: EventDetail; saved: boolean; following: boolean };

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

export type EventsPage = { events: EventSummary[]; nextCursor: string | null };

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
  };
};

/** GET /api/orders */
export type OrderHistory = {
  orders: {
    id: string;
    reference: string;
    status: OrderStatus;
    quantity: number;
    amountKobo: number;
    createdAt: string;
    paidAt: string | null;
    refundReason: string | null;
    canAskForRefund: boolean;
    refundAskStatus: "PENDING" | "APPROVED" | "DECLINED" | null;
    refundAskNote: string | null;
    event: { title: string; slug: string; venue: string; startsAt: string };
    ticketType: { name: string };
    tickets: { checkedInAt: string | null }[];
  }[];
  summary: { totalSpentKobo: number; ticketsBought: number; eventsAttended: number };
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
  event: { title: string; slug: string; venue: string; campus: string; startsAt: string; category: string };
  ticketType: { name: string };
  /** QR code as a PNG data URL. */
  qr: string;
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
};
