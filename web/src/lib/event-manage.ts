import { Prisma } from "@prisma/client";
import { guestLimit, hostingFeeKobo, isAllFree } from "./pricing";
import { FeeTopUpError, feePaidKobo, guestsCovered } from "./activation";
import { ONLINE_VENUE } from "./guests";
import { prisma } from "./db";
import { UserError } from "./api";
import { isAdmin, publishesWithoutReview, type SessionUser } from "./auth";
import { isCampus } from "./campus";
import { dateParts, eventTimesProblem, hasEnded } from "./format";
import { ownsFlyer } from "./images";
import { toKobo, type EventInput } from "./event-input";
import { audit } from "./audit";
import { refundOrder, releaseOrder } from "./tickets";
import { later } from "./later";
import { layout, sendEmail } from "./email";
import { sendEventChanged, sendEventReviewed } from "./notify";
import { deliverGuestEmails, queueForAllGuests } from "./guest-emails";

/** An event the user may manage: its organizer, or any admin. Throws 404/403 otherwise. */
export async function loadManagedEvent(eventId: string, user: SessionUser | null) {
  if (!user) throw new UserError("Log in first", 401);
  const event = await prisma.event.findUnique({ where: { id: eventId }, include: { ticketTypes: true } });
  if (!event) throw new UserError("Event not found", 404);
  if (event.organizerId !== user.id && !isAdmin(user)) throw new UserError("You can only manage your own events", 403);
  return event;
}

const fmt = (d: Date) => {
  const p = dateParts(d);
  return `${p.weekday} ${p.day} ${p.month}, ${p.time}`;
};

/**
 * Saves an organizer's changes. Rules, so nobody who already paid is short-changed:
 *  - a ticket type's price can only change while none are sold or being paid for
 *  - its quantity can't go below what's sold or being paid for
 *  - a ticket type can only be removed if nobody ever ordered it
 * Ticket holders are emailed when the date, time or venue changes.
 * A rejected event goes back to review when edited (even a verified organizer's); edits to a live event are
 * flagged for admins.
 */
export async function updateEvent(eventId: string, user: SessionUser, data: EventInput) {
  const event = await loadManagedEvent(eventId, user);
  if (event.cancelledAt) throw new UserError("This event is cancelled and can't be edited");
  if (hasEnded(event)) throw new UserError("This event has ended and can't be edited");
  const timesProblem = eventTimesProblem(data.startsAt, data.endsAt);
  if (timesProblem) throw new UserError(timesProblem);
  if (data.startsAt.getTime() !== event.startsAt.getTime() && data.startsAt < new Date()) {
    throw new UserError("The new start time must be in the future");
  }
  if (data.imageUrl && data.imageUrl !== event.imageUrl && !(await ownsFlyer(user.id, data.imageUrl))) {
    throw new UserError("Upload the flyer again, then save");
  }

  // Private and code-only events are online. Switching between public and the others is only possible before
  // anyone has a ticket or a registration (they'd lose their tickets, or their guest page); code-only and private
  // can swap any time and keep their guests.
  const access = data.access ?? "PUBLIC";
  const online = access !== "PUBLIC";
  if ((access === "PUBLIC") !== (event.access === "PUBLIC")) {
    const [orders, regs] = await Promise.all([prisma.order.count({ where: { eventId } }), prisma.registration.count({ where: { eventId } })]);
    if (orders + regs > 0) {
      throw new UserError(
        event.access === "PUBLIC"
          ? "This event already has ticket orders, so it has to stay public."
          : "This event already has guests, so it can't become a public event.",
      );
    }
  }
  data = { ...data, venue: online ? ONLINE_VENUE : (data.venue ?? "") };

  const changes: string[] = [];
  if (data.startsAt.getTime() !== event.startsAt.getTime()) {
    changes.push(`New start time: ${fmt(data.startsAt)} (was ${fmt(event.startsAt)}).`);
  }
  if (data.endsAt.getTime() !== event.endsAt?.getTime()) {
    changes.push(`New end time: ${fmt(data.endsAt)}.`);
  }
  if (data.venue !== event.venue) changes.push(`New venue: ${data.venue} (was ${event.venue}).`);
  // A new start time or venue lets people who'd already bought ask for a refund.
  const majorChange = data.startsAt.getTime() !== event.startsAt.getTime() || data.venue !== event.venue;

  // What guests of a private or code-only event are told about (the new meeting link itself is never emailed).
  const guestChanges: string[] = [];
  if (online && event.access !== "PUBLIC") {
    if (data.startsAt.getTime() !== event.startsAt.getTime()) {
      guestChanges.push(`New start time: ${fmt(data.startsAt)} (Lagos time). It was ${fmt(event.startsAt)}.`);
    }
    if (data.endsAt.getTime() !== event.endsAt?.getTime()) guestChanges.push(`It now ends at ${fmt(data.endsAt)}.`);
    if (data.meetingUrl !== undefined) {
      const before = (await prisma.eventGuestInfo.findUnique({ where: { eventId }, select: { meetingUrl: true } }))?.meetingUrl ?? null;
      const after = data.meetingUrl || null;
      if (after && after !== before) {
        guestChanges.push(
          before
            ? "The meeting link has changed. Use the button below to open your guest page and join with the new link."
            : "The meeting link is now on your guest page.",
        );
      }
    }
  }

  const keep = new Set(data.ticketTypes.filter((t) => t.id).map((t) => t.id!));
  for (const id of keep) {
    if (!event.ticketTypes.some((t) => t.id === id)) throw new UserError("A ticket type doesn't belong to this event");
  }
  const removed = event.ticketTypes.filter((t) => !keep.has(t.id));

  const admin = isAdmin(user);
  // The hosting fee (N500 for a free public event, by guest limit for a free online one).
  // Never paid: the event waits, hidden, until it is (UNPAID). Paid, but the edit needs more (more guests, or
  // a private event made public): the organizer pays the difference first, then saves again.
  // Public events that were free before the fee existed (or were already free) aren't charged for an edit.
  const newTypes = data.ticketTypes.map((t) => ({ priceKobo: toKobo(t.priceNaira), quantity: t.quantity }));
  const nowFree = isAllFree(newTypes);
  const becameFree = nowFree && !isAllFree(event.ticketTypes);
  const required = admin ? 0 : hostingFeeKobo(access, newTypes);
  const paidFee = admin ? 0 : await feePaidKobo(eventId);
  if (paidFee > 0 && required > paidFee) {
    const guests = guestLimit(newTypes);
    const covered = guestsCovered(paidFee);
    throw new FeeTopUpError(
      { access: access, guests },
      required - paidFee,
      access === "PUBLIC"
        ? `Free public events cost ${required / 100} naira to host. Pay the ${(required - paidFee) / 100} naira difference, then save again.`
        : `Your fee covers up to ${covered} guests. Pay ${(required - paidFee) / 100} naira more to allow ${guests}, then save again.`,
    );
  }
  const needsFee =
    !admin && paidFee === 0 && !event.activationPaidAt && (online ? required > 0 : event.status === "UNPAID" ? nowFree : becameFree);
  // An event waiting for the fee that now has paid tickets: a verified organizer's goes live, others go to review.
  const published = !needsFee && event.status === "UNPAID" && !admin && publishesWithoutReview(user);
  await prisma.$transaction(async (tx) => {
    for (const t of removed) {
      const orders = await tx.order.count({ where: { ticketTypeId: t.id } });
      const regs = await tx.registration.count({ where: { ticketTypeId: t.id } });
      if (orders + regs > 0) {
        throw new UserError(`“${t.name}” has orders, so it can't be removed. Lower its quantity to stop selling it.`);
      }
      await tx.ticketType.delete({ where: { id: t.id } });
    }
    for (const t of data.ticketTypes) {
      const priceKobo = toKobo(t.priceNaira);
      if (!t.id) {
        await tx.ticketType.create({ data: { eventId, name: t.name, priceKobo, quantity: t.quantity } });
        continue;
      }
      // Conditional, so a sale landing at the same moment can't slip under the new limits.
      const n = await tx.$executeRaw`
        UPDATE "TicketType" SET "name" = ${t.name}, "quantity" = ${t.quantity}, "priceKobo" = ${priceKobo}
        WHERE "id" = ${t.id} AND "sold" + "held" <= ${t.quantity}
          AND ("priceKobo" = ${priceKobo} OR "sold" + "held" = 0)`;
      if (n === 0) {
        const cur = event.ticketTypes.find((x) => x.id === t.id)!;
        const taken = cur.sold + cur.held;
        throw new UserError(
          cur.priceKobo !== priceKobo && taken > 0
            ? `“${cur.name}” already has buyers, so its price can't change. Add a new ticket type instead.`
            : `“${cur.name}” already has ${taken} sold or being paid for, so its quantity can't go below that.`,
        );
      }
    }
    await tx.event.update({
      where: { id: eventId },
      data: {
        title: data.title,
        description: data.description,
        category: data.category,
        venue: data.venue,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        imageUrl: data.imageUrl || null,
        ...(data.campus && isCampus(data.campus) ? { campus: data.campus } : {}),
        ...(online ? { maxPerUser: 1 } : data.maxPerUser ? { maxPerUser: data.maxPerUser } : {}),
        access: access,
        linkMode: access === "PRIVATE" ? (data.linkMode ?? event.linkMode ?? "PERSONAL") : null,
        registrationClosesAt: online ? (data.registrationClosesAt ?? null) : null,
        // Left out of the request: keep it as it is.
        guestsNeedAccount: online ? (data.guestsNeedAccount ?? event.guestsNeedAccount) : false,
        ...(majorChange ? { majorChangeAt: new Date() } : {}),
        ...(needsFee
          ? { status: "UNPAID" } // hidden until the free-event fee is paid
          : event.status === "UNPAID"
            ? published
              ? { status: "APPROVED", reviewedAt: new Date() } // now has paid tickets, verified organizer: live
              : { status: "PENDING" } // now has paid tickets, so no fee: straight to review
            : event.status === "REJECTED" && !admin
              ? { status: "PENDING", reviewNote: null, reviewedAt: null } // fixed and sent back for review
              : event.status === "APPROVED" && !admin
                ? { editedAt: new Date() }
                : {}),
      } satisfies Prisma.EventUpdateInput,
    });
    if (online) {
      // Left out of the request: keep the link as it is.
      const meetingUrl = data.meetingUrl === undefined ? undefined : data.meetingUrl || null;
      await tx.eventGuestInfo.upsert({ where: { eventId }, create: { eventId, meetingUrl: meetingUrl ?? null }, update: { meetingUrl } });
    }
  });

  await audit({
    actorId: user.id,
    action: "EVENT_EDITED",
    targetType: "EVENT",
    targetId: eventId,
    summary: `Edited ${data.title}${changes.length ? ` (${changes.length} change${changes.length === 1 ? "" : "s"} emailed to ticket holders)` : ""}`,
    detail: { changes },
  });
  if (changes.length) later(() => sendEventChanged(eventId, changes));
  if (guestChanges.length) {
    later(async () => {
      if (await queueForAllGuests(eventId, "CHANGED", { changes: guestChanges })) await deliverGuestEmails({ eventId });
    });
  }
  if (published) later(() => sendEventReviewed(eventId));
  return prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { ticketTypes: true } });
}

/**
 * Cancels an event: stops sales, voids every ticket, and refunds every paid order.
 * Refunds go out in the background; any the payment hub couldn't take are retried daily (and shown to admins).
 */
export async function cancelEvent(eventId: string, user: SessionUser, reason: string) {
  const event = await loadManagedEvent(eventId, user);
  if (event.cancelledAt) throw new UserError("This event is already cancelled");

  const marked = await prisma.event.updateMany({
    where: { id: eventId, cancelledAt: null },
    data: { cancelledAt: new Date(), cancelReason: reason },
  });
  if (marked.count === 0) throw new UserError("This event is already cancelled");

  // People in the middle of paying: free their seats. A payment that still lands is refunded automatically.
  const holding = await prisma.order.findMany({ where: { eventId, status: "PENDING" }, select: { reference: true } });
  for (const o of holding) await releaseOrder(o.reference);

  const paid = await prisma.order.findMany({ where: { eventId, status: "PAID" }, select: { id: true } });
  await audit({
    actorId: user.id,
    action: "EVENT_CANCELLED",
    targetType: "EVENT",
    targetId: eventId,
    summary: `Cancelled ${event.title}: ${paid.length} order${paid.length === 1 ? "" : "s"} to refund`,
    detail: { reason },
  });

  later(async () => {
    await emailCancellation(eventId);
    for (const o of paid) {
      try {
        await refundOrder(o.id, `The event was cancelled: ${reason}`);
      } catch (err) {
        console.error("Refund after cancellation failed", o.id, err);
      }
    }
  });
  return { refunds: paid.length };
}

async function emailCancellation(eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { title: true, startsAt: true, cancelReason: true } });
  if (!event) return;
  const buyers = await prisma.order.findMany({
    where: { eventId, status: { in: ["PAID", "REFUND_PENDING", "REFUNDED"] } },
    distinct: ["userId"],
    select: { amountKobo: true, user: { select: { email: true, name: true } } },
  });
  for (const b of buyers) {
    const { html, text } = layout({
      heading: `${event.title} has been cancelled`,
      paragraphs: [
        `Hi ${b.user.name.split(" ")[0]}, sorry: the organizer cancelled ${event.title} (${fmt(event.startsAt)}).`,
        ...(event.cancelReason ? [`Reason: ${event.cancelReason}`] : []),
        b.amountKobo > 0
          ? "We're refunding your payment in full. It goes back to the card or account you paid with; banks usually take 3 to 10 working days."
          : "Your free tickets have been cancelled.",
      ],
      button: { label: "See my orders", href: "/tickets/history" },
    });
    await sendEmail({ to: b.user.email, subject: `Cancelled: ${event.title}`, html, text });
  }
  // Guests of private and code-only events (no accounts, free registration): through the guest email log,
  // so any that fail are tried again and shown to the organizer.
  if (await queueForAllGuests(eventId, "CANCELLED")) await deliverGuestEmails({ eventId });
}

/** Retries refunds the payment hub didn't accept yet (called by the daily job and by admins). */
export async function retryPendingRefunds(limit = 50) {
  const orders = await prisma.order.findMany({
    where: { status: "REFUND_PENDING", refundRequestedAt: null },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, refundReason: true },
  });
  let done = 0;
  for (const o of orders) {
    try {
      await refundOrder(o.id, o.refundReason ?? "Refund");
      done++;
    } catch (err) {
      console.error("Refund retry failed", o.id, err);
    }
  }
  return { tried: orders.length, done };
}
