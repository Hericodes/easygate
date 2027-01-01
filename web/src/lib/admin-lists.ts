import type { Prisma } from "@prisma/client";
import { isSuperAdmin, isVerifiedOrganizer, ROLE_LABEL, type SessionUser } from "./auth";
import { prisma } from "./db";
import { DELETED_NAME, NOT_DELETED } from "./deleted-account";
import { hasEnded } from "./format";
import { balances } from "./payouts";
import { PAYOUT_PROMISE_HOURS } from "./pricing";
import { SUPPORT_TOPICS } from "./support";
import { accountIsNew } from "./withdrawals";

/**
 * What the admin pages show, each written out field by field. The website's pages (app/admin) and the phone app
 * (GET /api/admin/...) both use these, so admins see the same things in both.
 */

/** The most rows in one list. */
export const LIST_LIMIT = 50;
export const ACTIVITY_LIMIT = 200;

type Wanted = string | null | undefined;
type Tabs = readonly { value: string; label: string }[];

/** The tab asked for, or `otherwise` if there's no such tab. */
const pickTab = <T extends Tabs>(tabs: T, wanted: Wanted, otherwise: T[number]["value"]): T[number]["value"] =>
  tabs.find((t) => t.value === wanted)?.value ?? otherwise;

const searchFor = (q: Wanted) => q?.trim() || undefined;
const containing = (q: string) => ({ contains: q, mode: "insensitive" as const });
const PAYOUT_WAITING = { kind: "WITHDRAWAL", status: "PENDING" };

/** How much is waiting for an admin, by page. */
export async function adminWaiting() {
  const [events, applications, unverified, help, refundRequests, refundsToRetry, payoutRequests] = await Promise.all([
    prisma.event.count({ where: { status: "PENDING" } }),
    prisma.organizerApplication.count({ where: { status: "PENDING" } }),
    prisma.user.count({
      where: {
        role: "ORGANIZER",
        organizerVerifiedAt: null,
        OR: [{ verificationRequestedAt: { not: null } }, { payouts: { some: PAYOUT_WAITING } }],
      },
    }),
    prisma.supportRequest.count({ where: { status: "OPEN" } }),
    prisma.order.count({ where: { refundAskStatus: "PENDING" } }),
    prisma.order.count({ where: { status: "REFUND_PENDING", refundRequestedAt: null } }),
    prisma.payout.count({ where: PAYOUT_WAITING }),
  ]);
  return {
    events,
    /** Applications from before open hosting, and unverified organizers who asked to be verified or are waiting for a payout. */
    organizers: applications + unverified,
    help,
    refundRequests,
    /** Refunds the payment hub didn't accept. */
    refundsToRetry,
    payoutRequests,
  };
}

export async function adminOverview() {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 864e5);
  const [users, newUsers, organizers, liveEvents, tickets, checkedIn, revenue, events, applications, payments] = await Promise.all([
    prisma.user.count({ where: NOT_DELETED }),
    prisma.user.count({ where: { createdAt: { gte: weekAgo }, ...NOT_DELETED } }),
    prisma.user.count({ where: { role: "ORGANIZER" } }),
    prisma.event.count({ where: { status: "APPROVED", startsAt: { gte: now } } }),
    prisma.ticket.count(),
    prisma.ticket.count({ where: { checkedInAt: { not: null } } }),
    prisma.order.aggregate({ where: { status: "PAID" }, _sum: { amountKobo: true } }),
    prisma.event.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: { id: true, title: true, category: true, imageUrl: true, startsAt: true, createdAt: true, organizer: { select: { name: true } } },
    }),
    prisma.organizerApplication.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: { id: true, orgName: true, createdAt: true, user: { select: { name: true } } },
    }),
    prisma.order.findMany({
      where: { status: "PAID" },
      orderBy: { paidAt: "desc" },
      take: 5,
      select: { id: true, amountKobo: true, quantity: true, paidAt: true, user: { select: { name: true } }, event: { select: { title: true } } },
    }),
  ]);
  return {
    stats: { users, newUsers, organizers, liveEvents, tickets, checkedIn, revenueKobo: revenue._sum.amountKobo ?? 0 },
    /** The five that have waited longest. */
    events,
    applications,
    payments,
  };
}

export const EVENT_TABS = [
  { value: "PENDING", label: "Waiting" },
  { value: "EDITED", label: "Edited since approval" },
  { value: "APPROVED", label: "Live" },
  { value: "REJECTED", label: "Not approved" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "ALL", label: "All" },
] as const;

/** What each events tab shows. */
function eventsIn(tab: string): Prisma.EventWhereInput {
  if (tab === "ALL") return {};
  if (tab === "EDITED") return { status: "APPROVED", editedAt: { not: null }, cancelledAt: null };
  if (tab === "CANCELLED") return { cancelledAt: { not: null } };
  if (tab === "APPROVED") return { status: "APPROVED", cancelledAt: null };
  return { status: tab };
}

/** Events to review, and the rest by stage. Waiting ones come oldest first. */
export async function adminEvents({ status, q }: { status?: Wanted; q?: Wanted }) {
  const tab = pickTab(EVENT_TABS, status, "PENDING");
  const search = searchFor(q);
  const [counts, events] = await Promise.all([
    Promise.all(EVENT_TABS.map((t) => prisma.event.count({ where: eventsIn(t.value) }))),
    prisma.event.findMany({
      where: { ...eventsIn(tab), ...(search ? { title: containing(search) } : {}) },
      orderBy: { createdAt: tab === "PENDING" ? "asc" : "desc" },
      take: LIST_LIMIT,
      include: { organizer: { select: { name: true, email: true } }, ticketTypes: { orderBy: { priceKobo: "asc" } } },
    }),
  ]);
  return {
    tab,
    q: search,
    tabs: EVENT_TABS.map((t, i) => ({ ...t, count: counts[i] })),
    events: events.map((e) => ({
      id: e.id,
      slug: e.slug,
      title: e.title,
      description: e.description,
      category: e.category,
      imageUrl: e.imageUrl,
      venue: e.venue,
      access: e.access,
      startsAt: e.startsAt,
      createdAt: e.createdAt,
      status: e.status,
      ended: hasEnded(e),
      edited: Boolean(e.editedAt),
      cancelled: Boolean(e.cancelledAt),
      cancelReason: e.cancelReason,
      reviewNote: e.reviewNote,
      organizer: e.organizer,
      sold: e.ticketTypes.reduce((n, t) => n + t.sold, 0),
      ticketTypes: e.ticketTypes.map((t) => ({ id: t.id, name: t.name, priceKobo: t.priceKobo, quantity: t.quantity, sold: t.sold })),
    })),
  };
}

/**
 * Organizers, those needing an admin first: unverified with a payout waiting or who asked to be verified, then other
 * unverified, then verified. `applications`: sent before open hosting and still waiting.
 */
export async function adminOrganizers() {
  const [applications, organizers] = await Promise.all([
    prisma.organizerApplication.findMany({
      where: { status: "PENDING" },
      include: { user: { select: { name: true, email: true, role: true, avatarUrl: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "ORGANIZER" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        createdAt: true,
        organizerVerifiedAt: true,
        verificationRequestedAt: true,
        payoutAccount: { select: { accountName: true, bankName: true } },
        applications: { where: { status: "APPROVED" }, orderBy: { reviewedAt: "desc" }, take: 1 },
        _count: { select: { events: true } },
        payouts: { where: PAYOUT_WAITING, select: { amountKobo: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
  ]);

  const rows = organizers.map((o) => {
    const details = o.applications[0];
    return {
      id: o.id,
      name: o.name,
      email: o.email,
      phone: details?.phone ?? o.phone,
      avatarUrl: o.avatarUrl,
      orgName: details?.orgName ?? o.name,
      socialHandle: details?.socialHandle ?? null,
      eventTypes: details?.eventTypes ?? null,
      message: details?.message ?? null,
      verifiedAt: o.organizerVerifiedAt,
      verificationRequestedAt: o.verificationRequestedAt,
      /** Payouts they've asked for and not been sent. */
      requestedKobo: o.payouts.reduce((n, p) => n + p.amountKobo, 0),
      account: o.payoutAccount,
      events: o._count.events,
      hostingSince: details?.reviewedAt ?? o.createdAt,
    };
  });
  const rank = (o: (typeof rows)[number]) => (o.verifiedAt ? 2 : o.requestedKobo || o.verificationRequestedAt ? 0 : 1);
  return {
    applications: applications.map((a) => ({
      id: a.id,
      orgName: a.orgName,
      phone: a.phone,
      socialHandle: a.socialHandle,
      eventTypes: a.eventTypes,
      createdAt: a.createdAt,
      user: a.user,
      roleLabel: ROLE_LABEL[a.user.role],
    })),
    organizers: rows.sort((a, b) => rank(a) - rank(b)),
    unverified: rows.filter((o) => !o.verifiedAt).length,
  };
}

export const USER_TABS = [
  { value: "ALL", label: "Everyone" },
  { value: "STUDENT", label: "Students" },
  { value: "ORGANIZER", label: "Organizers" },
  { value: "ADMIN", label: "Admins" },
] as const;

/** Accounts, newest first, each with the roles this admin may give it (null: none). */
export async function adminUsers(me: SessionUser, { role, q }: { role?: Wanted; q?: Wanted }) {
  const tab = pickTab(USER_TABS, role, "ALL");
  const search = searchFor(q);
  const superAdmin = isSuperAdmin(me);
  const users = await prisma.user.findMany({
    where: {
      ...NOT_DELETED,
      ...(tab === "ADMIN" ? { role: { in: ["ADMIN", "SUPER_ADMIN"] } } : tab !== "ALL" ? { role: tab } : {}),
      ...(search ? { OR: [{ name: containing(search) }, { email: containing(search) }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: { id: true, name: true, email: true, role: true, avatarUrl: true, createdAt: true, _count: { select: { tickets: true, events: true } } },
  });

  const rolesFor = (u: { id: string; role: string }) => {
    if (u.id === me.id || u.role === "SUPER_ADMIN") return null;
    if (u.role === "ADMIN") return superAdmin ? ["ADMIN", "ORGANIZER", "STUDENT"] : null;
    return superAdmin ? ["STUDENT", "ORGANIZER", "ADMIN"] : ["STUDENT", "ORGANIZER"];
  };
  return {
    tab,
    q: search,
    tabs: USER_TABS,
    superAdmin,
    users: users.map(({ _count, ...u }) => ({ ...u, tickets: _count.tickets, events: _count.events, you: u.id === me.id, roles: rolesFor(u) })),
  };
}

export const ORDER_TABS = [
  { value: "ASKED", label: "Refund requests" },
  { value: "ALL", label: "All" },
  { value: "PAID", label: "Paid" },
  { value: "REFUND_PENDING", label: "Refunding" },
  { value: "REFUNDED", label: "Refunded" },
  { value: "PENDING", label: "Paying now" },
  { value: "EXPIRED", label: "Not completed" },
  { value: "FAILED", label: "Failed" },
] as const;

/** Payments, e.g. to look one up when a student says "I paid but have no ticket". */
export async function adminOrders({ status, q }: { status?: Wanted; q?: Wanted }) {
  const tab = pickTab(ORDER_TABS, status, "ALL");
  const search = searchFor(q);
  const [orders, asked] = await Promise.all([
    prisma.order.findMany({
      where: {
        ...(tab === "ALL" ? {} : tab === "ASKED" ? { refundAskStatus: "PENDING" } : { status: tab }),
        ...(search
          ? {
              OR: [
                { reference: containing(search) },
                { user: { email: containing(search) } },
                { user: { name: containing(search) } },
                { event: { title: containing(search) } },
              ],
            }
          : {}),
      },
      // Refund requests: the most urgent (event soonest) first.
      orderBy: tab === "ASKED" ? { event: { startsAt: "asc" } } : { createdAt: "desc" },
      take: LIST_LIMIT,
      include: {
        user: { select: { name: true, email: true } },
        event: { select: { title: true, slug: true, startsAt: true } },
        ticketType: { select: { name: true } },
        _count: { select: { tickets: true } },
        tickets: { where: { checkedInAt: { not: null } }, select: { id: true } },
      },
    }),
    prisma.order.count({ where: { refundAskStatus: "PENDING" } }),
  ]);
  return {
    tab,
    q: search,
    tabs: ORDER_TABS.map((t) => ({ ...t, count: t.value === "ASKED" ? asked : 0 })),
    orders: orders.map((o) => ({
      id: o.id,
      reference: o.reference,
      status: o.status,
      amountKobo: o.amountKobo,
      quantity: o.quantity,
      createdAt: o.createdAt,
      user: o.user,
      event: o.event,
      ticketType: o.ticketType.name,
      tickets: o._count.tickets,
      checkedIn: o.tickets.length,
      refundReason: o.status === "REFUND_PENDING" || o.status === "REFUNDED" ? o.refundReason : null,
      /** The payment hub didn't accept the refund yet: an admin can try again. */
      refundStuck: o.status === "REFUND_PENDING" && !o.refundRequestedAt,
      /** The buyer's request, waiting for an answer. */
      ask: o.status === "PAID" && o.refundAskStatus === "PENDING" ? { at: o.refundAskedAt, reason: o.refundAskReason } : null,
    })),
  };
}

const ACCOUNT = { select: { bankName: true, accountNumber: true, accountName: true, updatedAt: true } };

/**
 * Money held for organizers and their payout requests. Ticket money sits in Avenz Lab's balance (it collects for
 * Look4Event through its payment hub); admins send each requested payout by bank transfer, then mark it paid.
 */
export async function adminPayouts() {
  const all = (await balances()).sort((a, b) => b.balanceKobo - a.balanceKobo);
  const person = { id: true, name: true, email: true, role: true, organizerVerifiedAt: true, payoutAccount: ACCOUNT };
  const [people, eventFees, recent, requests] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: all.map((b) => b.organizerId) } }, select: person }),
    prisma.eventActivation.aggregate({ where: { status: "PAID" }, _sum: { amountKobo: true }, _count: true }),
    prisma.payout.findMany({
      where: { kind: "WITHDRAWAL", status: { not: "PENDING" } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { organizer: { select: { name: true } } },
    }),
    // Oldest first: the order they should be paid in.
    prisma.payout.findMany({ where: PAYOUT_WAITING, orderBy: { createdAt: "asc" }, include: { organizer: { select: person } } }),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const balanceOf = new Map(all.map((b) => [b.organizerId, b]));
  const sum = (f: (b: (typeof all)[number]) => number) => all.reduce((n, b) => n + f(b), 0);

  return {
    stats: {
      heldKobo: sum((b) => Math.max(0, b.balanceKobo)),
      availableKobo: sum((b) => b.availableKobo),
      pendingKobo: sum((b) => b.pendingKobo),
      serviceFeesKobo: sum((b) => b.feeKobo),
      eventFeesKobo: eventFees._sum.amountKobo ?? 0,
      eventFees: eventFees._count,
    },
    requests: requests.map((p) => {
      const account = p.organizer.payoutAccount;
      const balance = balanceOf.get(p.organizerId);
      return {
        id: p.id,
        amountKobo: p.amountKobo,
        createdAt: p.createdAt,
        late: Date.now() - p.createdAt.getTime() > PAYOUT_PROMISE_HOURS * 3600e3,
        organizer: { id: p.organizer.id, name: p.organizer.name, email: p.organizer.email, verified: isVerifiedOrganizer(p.organizer) },
        account,
        /** The account saved now isn't the one shown when they asked (kept in the note). */
        accountChanged: Boolean(account && p.note && !p.note.includes(`••••${account.accountNumber.slice(-4)}`)),
        accountNew: Boolean(account && accountIsNew(account)),
        /** What's left after this is less than what upcoming events still have to earn, so part of it is early money. */
        early: Boolean(balance && balance.upcomingKobo > 0 && balance.balanceKobo < balance.upcomingKobo),
      };
    }),
    recent: recent.map((p) => ({
      id: p.id,
      organizer: p.organizer.name,
      amountKobo: p.amountKobo,
      status: p.status,
      at: p.completedAt ?? p.createdAt,
      reference: p.reference ?? p.transferCode,
      failureReason: p.failureReason,
    })),
    organizers: all.map((b) => {
      const p = byId.get(b.organizerId);
      return {
        id: b.organizerId,
        name: p?.name ?? DELETED_NAME,
        email: p?.email ?? null,
        verified: p ? isVerifiedOrganizer(p) : null,
        account: p?.payoutAccount ?? null,
        earnedKobo: b.earnedKobo,
        paidOutKobo: b.paidOutKobo,
        balanceKobo: b.balanceKobo,
        availableKobo: b.availableKobo,
      };
    }),
  };
}

export const SUPPORT_TABS = [
  { value: "OPEN", label: "Waiting" },
  { value: "CLOSED", label: "Done" },
] as const;

/** Messages from the Help page: waiting ones oldest first. Admins reply by email. */
export async function adminSupport({ status }: { status?: Wanted }) {
  const tab = pickTab(SUPPORT_TABS, status, "OPEN");
  const requests = await prisma.supportRequest.findMany({
    where: { status: tab },
    orderBy: { createdAt: tab === "OPEN" ? "asc" : "desc" },
    take: 100,
    select: { id: true, name: true, email: true, topic: true, reference: true, message: true, status: true, createdAt: true, closedAt: true },
  });
  const label = (topic: string) => SUPPORT_TOPICS.find((t) => t.value === topic)?.label ?? topic;
  return { tab, tabs: SUPPORT_TABS, requests: requests.map((r) => ({ ...r, topic: label(r.topic) })) };
}

export const ACTIVITY_TABS = [
  { value: "ALL", label: "Everything" },
  { value: "EVENT", label: "Events" },
  { value: "APPLICATION", label: "Organizers" },
  { value: "USER", label: "Roles & accounts" },
  { value: "ORDER", label: "Refunds" },
  { value: "PAYOUT", label: "Payouts" },
  { value: "TICKET", label: "Transfers" },
  { value: "SUPPORT", label: "Help" },
] as const;

/** The action log: who approved, rejected, refunded, changed a role or recorded a payout, and when. */
export async function adminActivity({ kind, q }: { kind?: Wanted; q?: Wanted }) {
  const tab = pickTab(ACTIVITY_TABS, kind, "ALL");
  const search = searchFor(q);
  const entries = await prisma.auditLog.findMany({
    where: {
      ...(tab === "ALL" ? {} : { targetType: tab }),
      ...(search ? { OR: [{ summary: containing(search) }, { actor: { name: containing(search) } }, { actor: { email: containing(search) } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: ACTIVITY_LIMIT,
    select: { id: true, summary: true, createdAt: true, actor: { select: { name: true, email: true } } },
  });
  return { tab, q: search, tabs: ACTIVITY_TABS, entries };
}
