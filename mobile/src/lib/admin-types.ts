import type { ReviewStatus } from "./organizer-types";
import type { Role } from "./types";

/** What the admin screens get (web/src/lib/admin-lists.ts). Dates are ISO strings. */

export type Tab = { value: string; label: string; count?: number };
/** A list with tabs: which one this is, and what was searched for. */
export type Listed = { tab: string; q?: string; tabs: Tab[] };
type Person = { name: string; email: string };

export type AdminOverview = {
  waiting: { events: number; organizers: number; help: number; refundRequests: number; refundsToRetry: number; payoutRequests: number };
  stats: { users: number; newUsers: number; organizers: number; liveEvents: number; tickets: number; checkedIn: number; revenueKobo: number };
  events: { id: string; title: string; category: string; imageUrl: string | null; startsAt: string; createdAt: string; organizer: { name: string } }[];
  applications: { id: string; orgName: string; createdAt: string; user: { name: string } }[];
  payments: { id: string; amountKobo: number; quantity: number; paidAt: string | null; user: { name: string }; event: { title: string } }[];
};

/** How "Send test email" went (web/src/lib/email-check.ts). */
export type EmailCheck = { ok: boolean; to: string; from: string; reason?: string; fix?: string; warning?: string };

export type AdminEvent = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  imageUrl: string | null;
  venue: string;
  access: "PUBLIC" | "CODE" | "PRIVATE";
  startsAt: string;
  createdAt: string;
  status: ReviewStatus;
  ended: boolean;
  /** Changed by the organizer after it was approved. */
  edited: boolean;
  cancelled: boolean;
  cancelReason: string | null;
  reviewNote: string | null;
  organizer: Person;
  sold: number;
  ticketTypes: { id: string; name: string; priceKobo: number; quantity: number; sold: number }[];
};
export type AdminEvents = Listed & { events: AdminEvent[] };

export type AdminApplication = {
  id: string;
  orgName: string;
  phone: string;
  socialHandle: string | null;
  eventTypes: string;
  createdAt: string;
  user: Person & { role: Role; avatarUrl: string | null };
  roleLabel: string;
};
export type AdminOrganizer = Person & {
  id: string;
  phone: string | null;
  avatarUrl: string | null;
  orgName: string;
  socialHandle: string | null;
  eventTypes: string | null;
  message: string | null;
  verifiedAt: string | null;
  verificationRequestedAt: string | null;
  /** Payouts they've asked for and not been sent. */
  requestedKobo: number;
  account: { accountName: string; bankName: string } | null;
  events: number;
  hostingSince: string;
};
/** `checklist`: what to check before verifying someone. */
export type AdminOrganizers = { applications: AdminApplication[]; organizers: AdminOrganizer[]; unverified: number; checklist: string };

export type AdminUser = Person & {
  id: string;
  role: Role;
  avatarUrl: string | null;
  createdAt: string;
  tickets: number;
  events: number;
  you: boolean;
  /** The roles you may give this account, or null if you can't change it. */
  roles: Role[] | null;
};
export type AdminUsers = Listed & { superAdmin: boolean; users: AdminUser[] };

export type AdminOrder = {
  id: string;
  reference: string;
  status: string;
  amountKobo: number;
  quantity: number;
  createdAt: string;
  user: Person;
  event: { title: string; slug: string; startsAt: string };
  ticketType: string;
  tickets: number;
  checkedIn: number;
  refundReason: string | null;
  /** The payment hub didn't accept the refund yet: try again. */
  refundStuck: boolean;
  /** The buyer asked for their money back and is waiting for an answer. */
  ask: { at: string | null; reason: string | null } | null;
};
export type AdminOrders = Listed & { orders: AdminOrder[] };

export type BankDetails = { bankName: string; accountNumber: string; accountName: string; updatedAt: string };
export type PayoutRequest = {
  id: string;
  amountKobo: number;
  createdAt: string;
  /** Waiting longer than we promise. */
  late: boolean;
  organizer: Person & { id: string; verified: boolean };
  account: BankDetails | null;
  accountChanged: boolean;
  accountNew: boolean;
  /** Part of it is for events that haven't happened yet. */
  early: boolean;
};
export type PastPayout = { id: string; organizer: string; amountKobo: number; status: string; at: string; reference: string | null; failureReason: string | null };
export type OrganizerBalance = {
  id: string;
  name: string;
  email: string | null;
  /** null: the account was deleted. */
  verified: boolean | null;
  account: BankDetails | null;
  earnedKobo: number;
  paidOutKobo: number;
  balanceKobo: number;
  availableKobo: number;
};
export type AdminPayouts = {
  stats: { heldKobo: number; availableKobo: number; pendingKobo: number; serviceFeesKobo: number; eventFeesKobo: number; eventFees: number };
  requests: PayoutRequest[];
  recent: PastPayout[];
  organizers: OrganizerBalance[];
  rules: { earlyPercent: number; promiseHours: number; feePercent: number; checklist: string };
};

export type HelpRequest = Person & {
  id: string;
  topic: string;
  reference: string | null;
  message: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  closedAt: string | null;
};
export type AdminSupport = Listed & { requests: HelpRequest[] };

export type AdminActivity = Listed & { entries: { id: string; summary: string; createdAt: string; actor: Person | null }[] };
