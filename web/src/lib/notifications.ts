import { prisma } from "./db";
import { isAdmin, isOrganizer, type SessionUser } from "./auth";
import { dateParts, money, naira, soonLabel } from "./format";

/** Cookie holding when the user last opened the notifications page (ms timestamp). */
export const SEEN_COOKIE = "eg_notif_seen";

export type NoticeKind = "reminder" | "payment" | "organizer" | "admin" | "sales";

export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  href: string;
  at: Date;
};

const MINUTE = 60e3;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Notifications are worked out from real data each time (nothing is stored):
 * upcoming events you hold tickets for, unfinished payments, refunds, cancelled events,
 * tickets sent to you, door duty, new events from organizers you follow, your organizer
 * application, recent sales (organizers) and things to review (admins).
 */
export async function getNotifications(user: SessionUser): Promise<Notice[]> {
  const now = Date.now();
  const organizer = isOrganizer(user);

  const admin = isAdmin(user);
  // Both batches start at once: each query is a round trip to the database.
  const batchA = Promise.all([
    prisma.ticket.findMany({
      where: {
        userId: user.id,
        checkedInAt: null,
        voidedAt: null,
        event: { startsAt: { gte: new Date(now - 6 * HOUR), lte: new Date(now + 7 * DAY) } },
      },
      select: {
        code: true,
        createdAt: true,
        eventId: true,
        event: { select: { title: true, startsAt: true, venue: true } },
      },
      orderBy: { event: { startsAt: "asc" } },
    }),
    prisma.order.findMany({
      where: { userId: user.id, status: { in: ["PENDING", "EXPIRED"] }, createdAt: { gte: new Date(now - DAY), lte: new Date(now - 15 * MINUTE) } },
      select: { id: true, createdAt: true, event: { select: { title: true, slug: true } } },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    prisma.organizerApplication.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    admin
      ? prisma.organizerApplication.findMany({
          where: { status: "PENDING" },
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    organizer
      ? prisma.ticket.findMany({
          where: { event: { organizerId: user.id }, createdAt: { gte: new Date(now - DAY) } },
          select: { createdAt: true, eventId: true, event: { select: { title: true } } },
        })
      : Promise.resolve([]),
    admin
      ? prisma.event.findMany({ where: { status: "PENDING" }, select: { createdAt: true }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    organizer && !admin
      ? prisma.event.findMany({
          where: { organizerId: user.id, status: { in: ["APPROVED", "REJECTED"] }, reviewedAt: { gte: new Date(now - 14 * DAY) } },
          select: { id: true, title: true, status: true, reviewNote: true, reviewedAt: true },
        })
      : Promise.resolve([]),
  ]);

  const batchB = Promise.all([
    prisma.order.findMany({
      where: { userId: user.id, status: { in: ["REFUND_PENDING", "REFUNDED"] }, refundRequestedAt: { gte: new Date(now - 30 * DAY) } },
      select: { id: true, status: true, amountKobo: true, refundRequestedAt: true, refundedAt: true, eventId: true, event: { select: { title: true } } },
    }),
    // Cancelled events you had a ticket to (paid ones also get a refund notice; this covers free tickets too).
    prisma.event.findMany({
      where: { cancelledAt: { gte: new Date(now - 30 * DAY) }, tickets: { some: { userId: user.id } } },
      select: { id: true, slug: true, title: true, cancelledAt: true, cancelReason: true },
    }),
    prisma.ticketTransfer.findMany({
      where: { toUserId: user.id, createdAt: { gte: new Date(now - 14 * DAY) } },
      select: { id: true, createdAt: true, fromUser: { select: { name: true } }, ticket: { select: { code: true, voidedAt: true, event: { select: { title: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.eventStaff.findMany({
      where: { userId: user.id, event: { cancelledAt: null, startsAt: { gte: new Date(now - 6 * HOUR) } } },
      select: { id: true, createdAt: true, eventId: true, event: { select: { title: true, organizer: { select: { name: true } } } } },
    }),
    prisma.event.findMany({
      where: {
        status: "APPROVED",
        cancelledAt: null,
        access: { not: "PRIVATE" },
        reviewedAt: { gte: new Date(now - 7 * DAY) },
        startsAt: { gt: new Date(now) },
        organizer: { followers: { some: { followerId: user.id } } },
      },
      select: { id: true, slug: true, title: true, reviewedAt: true, createdAt: true, organizer: { select: { name: true } } },
      orderBy: { reviewedAt: "desc" },
      take: 5,
    }),
    admin
      ? prisma.order.findMany({ where: { refundAskStatus: "PENDING" }, select: { refundAskedAt: true }, orderBy: { refundAskedAt: "desc" } })
      : Promise.resolve([]),
    admin
      ? prisma.payout.findMany({ where: { kind: "WITHDRAWAL", status: "PENDING" }, select: { createdAt: true, amountKobo: true }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    // Your payout requests an admin has dealt with: sent, declined or returned by the bank.
    organizer
      ? prisma.payout.findMany({
          where: { organizerId: user.id, kind: "WITHDRAWAL", status: { in: ["SUCCESS", "FAILED", "REVERSED"] }, completedAt: { gte: new Date(now - 14 * DAY) } },
          select: { id: true, status: true, amountKobo: true, completedAt: true, failureReason: true },
          orderBy: { completedAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
  ]);
  const [[tickets, pending, application, waiting, sales, eventsToReview, reviewedEvents], [refunds, cancelled, received, doorDuty, followedEvents, refundAsks, payoutRequests, payoutsDone]] =
    await Promise.all([batchA, batchB]);

  const notes: Notice[] = [];

  const refundedEvents = new Set<string>();
  for (const o of refunds) {
    refundedEvents.add(o.eventId);
    const done = o.status === "REFUNDED";
    notes.push({
      id: `refund-${o.id}-${o.status}`,
      kind: "payment",
      title: done ? `Refund sent for ${o.event.title}` : `Refund on its way for ${o.event.title}`,
      body: done
        ? `${naira(o.amountKobo)} is back with your bank. It can take a few days to show.`
        : `We've sent the refund of ${naira(o.amountKobo)} to your bank. This usually takes up to 10 working days.`,
      href: "/tickets/history",
      at: (done ? o.refundedAt : null) ?? o.refundRequestedAt ?? new Date(now),
    });
  }

  for (const e of cancelled) {
    if (refundedEvents.has(e.id)) continue;
    notes.push({
      id: `cancelled-${e.id}`,
      kind: "payment",
      title: `${e.title} was cancelled`,
      body: e.cancelReason ? `The organizer said: ${e.cancelReason}` : "Sorry! Your ticket no longer works.",
      href: `/events/${e.slug}`,
      at: e.cancelledAt ?? new Date(now),
    });
  }

  for (const t of received) {
    notes.push({
      id: `transfer-${t.id}`,
      kind: "reminder",
      title: `${t.fromUser.name} sent you a ticket`,
      body: t.ticket.voidedAt ? `For ${t.ticket.event.title}. This ticket has since been cancelled.` : `For ${t.ticket.event.title}. It's in My tickets, ready for the gate.`,
      href: `/tickets/${t.ticket.code}`,
      at: t.createdAt,
    });
  }

  for (const s of doorDuty) {
    notes.push({
      id: `staff-${s.id}`,
      kind: "organizer",
      title: `You're on the door for ${s.event.title}`,
      body: `${s.event.organizer.name} added you as door staff. Open the scanner on the day to check guests in.`,
      href: `/organizer/events/${s.eventId}/scan`,
      at: s.createdAt,
    });
  }

  for (const e of followedEvents) {
    notes.push({
      id: `followed-${e.id}`,
      kind: "reminder",
      title: `New from ${e.organizer.name}: ${e.title}`,
      body: "An organizer you follow just posted an event.",
      href: `/events/${e.slug}`,
      at: e.reviewedAt ?? e.createdAt,
    });
  }

  // One reminder per upcoming event you hold a ticket for.
  const reminded = new Set<string>();
  for (const t of tickets) {
    if (reminded.has(t.eventId)) continue;
    reminded.add(t.eventId);
    const start = t.event.startsAt.getTime();
    const d = dateParts(t.event.startsAt);
    const when = start <= now ? "is happening now" : `is ${(soonLabel(t.event.startsAt) ?? `on ${d.weekday}`).toLowerCase()}`;
    notes.push({
      id: `reminder-${t.eventId}`,
      kind: "reminder",
      title: `${t.event.title} ${when}`,
      body: `${d.weekday}, ${d.day} ${d.month} at ${d.time} · ${t.event.venue}. Your QR ticket is ready.`,
      href: `/tickets/${t.code}`,
      at: new Date(Math.min(now, Math.max(t.createdAt.getTime(), start - 2 * DAY))),
    });
  }

  for (const o of pending) {
    notes.push({
      id: `payment-${o.id}`,
      kind: "payment",
      title: "Payment not completed",
      body: `Your order for ${o.event.title} wasn't paid, so no ticket was issued. You can try again.`,
      href: `/events/${o.event.slug}`,
      at: o.createdAt,
    });
  }

  if (application && !(organizer && application.status === "PENDING")) {
    const reviewedAt = application.reviewedAt ?? application.createdAt;
    if (application.status === "PENDING") {
      notes.push({
        id: `application-${application.id}`,
        kind: "organizer",
        title: "Organizer application under review",
        body: `We're reviewing your application for ${application.orgName}. We'll contact you on ${application.phone}.`,
        href: "/organizers/apply",
        at: application.createdAt,
      });
    } else if (application.status === "APPROVED") {
      if (!admin) {
        notes.push({
          id: `application-${application.id}`,
          kind: "organizer",
          title: "You can host events now",
          body: "Create your first event and start selling tickets.",
          href: "/organizer/events/new",
          at: reviewedAt,
        });
      }
    } else {
      notes.push({
        id: `application-${application.id}`,
        kind: "organizer",
        title: "Organizer application not approved",
        body: application.reviewNote ? `Reason: ${application.reviewNote}` : "You can update your details and apply again.",
        href: "/organizers/apply",
        at: reviewedAt,
      });
    }
  }

  if (waiting.length) {
    notes.push({
      id: "admin-applications",
      kind: "admin",
      title: `${waiting.length} organizer application${waiting.length === 1 ? "" : "s"} waiting`,
      body: "Review them so new organizers can start selling tickets.",
      href: "/admin/applications",
      at: waiting[0].createdAt,
    });
  }

  const byEvent = new Map<string, { title: string; count: number; last: number }>();
  for (const s of sales) {
    const entry = byEvent.get(s.eventId) ?? { title: s.event.title, count: 0, last: 0 };
    entry.count += 1;
    entry.last = Math.max(entry.last, s.createdAt.getTime());
    byEvent.set(s.eventId, entry);
  }
  for (const [eventId, e] of byEvent) {
    notes.push({
      id: `sales-${eventId}`,
      kind: "sales",
      title: `${e.count} ticket${e.count === 1 ? "" : "s"} sold for ${e.title}`,
      body: "In the last 24 hours. See who's coming in your dashboard.",
      href: `/organizer/events/${eventId}`,
      at: new Date(e.last),
    });
  }

  if (refundAsks.length) {
    notes.push({
      id: "admin-refund-asks",
      kind: "admin",
      title: `${refundAsks.length} refund request${refundAsks.length === 1 ? "" : "s"} waiting`,
      body: "Buyers asked for a refund after an event changed. Answer before the event starts.",
      href: "/admin/orders?status=ASKED",
      at: refundAsks[0].refundAskedAt ?? new Date(now),
    });
  }

  if (payoutRequests.length) {
    const total = payoutRequests.reduce((n, p) => n + p.amountKobo, 0);
    notes.push({
      id: "admin-payouts",
      kind: "admin",
      title: `${payoutRequests.length} payout request${payoutRequests.length === 1 ? "" : "s"} waiting (${money(total)})`,
      body: "Send the money by bank transfer, then mark each one as paid so the organizer is told.",
      href: "/admin/payouts#requests",
      at: payoutRequests[0].createdAt,
    });
  }

  for (const p of payoutsDone) {
    const amount = money(p.amountKobo);
    const reason = p.failureReason ? ` Reason: ${p.failureReason}` : "";
    notes.push({
      id: `payout-${p.id}-${p.status}`,
      kind: "payment",
      title:
        p.status === "SUCCESS"
          ? `${amount} has been sent to your bank`
          : p.status === "FAILED"
            ? `Your payout request for ${amount} was declined`
            : `Your bank sent back the payout of ${amount}`,
      body:
        p.status === "SUCCESS"
          ? "Most banks show it within minutes; some take a few hours."
          : `The money is back in your balance, so you can request it again.${reason}`,
      href: "/organizer/payouts",
      at: p.completedAt ?? new Date(now),
    });
  }

  if (eventsToReview.length) {
    notes.push({
      id: "admin-events",
      kind: "admin",
      title: `${eventsToReview.length} event${eventsToReview.length === 1 ? "" : "s"} waiting for review`,
      body: "Check them before they go live to students.",
      href: "/admin/events",
      at: eventsToReview[0].createdAt,
    });
  }

  for (const e of reviewedEvents) {
    const approved = e.status === "APPROVED";
    notes.push({
      id: `event-review-${e.id}`,
      kind: "organizer",
      title: approved ? `${e.title} is live` : `${e.title} wasn't approved`,
      body: approved
        ? "Students can now see your event and buy tickets. Share the link!"
        : e.reviewNote
          ? `Reason: ${e.reviewNote}`
          : "Contact the Look4Event team for details.",
      href: `/organizer/events/${e.id}`,
      at: e.reviewedAt ?? new Date(now),
    });
  }

  return notes.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** How many notifications are newer than the last visit to the notifications page. */
export async function countUnread(user: SessionUser, seenAt: number) {
  try {
    const notes = await getNotifications(user);
    return notes.filter((n) => n.at.getTime() > seenAt).length;
  } catch {
    return 0; // never let the bell break a page
  }
}
