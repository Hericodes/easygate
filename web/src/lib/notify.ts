import { prisma } from "./db";
import { issueToken } from "./auth-tokens";
import { isVerifiedOrganizer } from "./auth";
import { layout, sendEmail } from "./email";
import { dateParts, money } from "./format";
import { PAYOUT_PROMISE_HOURS } from "./pricing";
import { SITE } from "./site";

/**
 * Every email Look4Event sends. Each loads what it needs itself, so callers just pass an id
 * (usually through later(), after the response has gone).
 */

const when = (d: Date) => {
  const p = dateParts(d);
  return `${p.weekday}, ${p.day} ${p.month} ${p.year} at ${p.time}`;
};

export async function sendVerifyEmail(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user, "VERIFY_EMAIL");
  const { html, text } = layout({
    heading: "Confirm your email",
    paragraphs: [
      `Hi ${user.name.split(" ")[0]}, tap the button to confirm this is your email address.`,
      "You need a confirmed email to get free tickets and to send tickets to friends.",
    ],
    button: { label: "Confirm my email", href: `/verify-email?token=${token}` },
    footer: "The link works for 3 days. If you didn't create a Look4Event account, ignore this email.",
  });
  return sendEmail({ to: user.email, subject: "Confirm your Look4Event email", html, text });
}

export async function sendPasswordReset(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user, "RESET_PASSWORD");
  const { html, text } = layout({
    heading: "Reset your password",
    paragraphs: [`Hi ${user.name.split(" ")[0]}, someone (hopefully you) asked to reset your Look4Event password.`],
    button: { label: "Choose a new password", href: `/reset-password?token=${token}` },
    footer: "The link works for 1 hour and only once. If you didn't ask for this, ignore this email; your password stays the same.",
  });
  return sendEmail({ to: user.email, subject: "Reset your Look4Event password", html, text });
}

export async function sendOrderReceipt(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { email: true, name: true } },
      event: { select: { title: true, venue: true, startsAt: true } },
      ticketType: { select: { name: true } },
      tickets: { select: { code: true } },
    },
  });
  if (!order || order.status !== "PAID") return;
  const { html, text } = layout({
    heading: `You're going to ${order.event.title}`,
    paragraphs: [
      `Hi ${order.user.name.split(" ")[0]}, your ${order.quantity === 1 ? "ticket is" : `${order.quantity} tickets are`} ready.`,
      "Open My Tickets on Look4Event to show the QR code at the gate. Save it to your phone so it works without data.",
    ],
    details: [
      ["Event", order.event.title],
      ["When", when(order.event.startsAt)],
      ["Where", order.event.venue],
      ["Tickets", `${order.quantity} × ${order.ticketType.name}`],
      ["Paid", money(order.amountKobo)],
      ["Reference", order.reference],
      ...order.tickets.map((t, i) => [`Ticket ${i + 1} code`, t.code] as [string, string]),
    ],
    button: { label: "Show my tickets", href: "/tickets" },
  });
  await sendEmail({ to: order.user.email, subject: `Your tickets: ${order.event.title}`, html, text });
}

export async function sendRefundNotice(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { email: true, name: true } }, event: { select: { title: true, access: true } } },
  });
  if (!order) return;
  const paid = order.amountKobo > 0;
  const { html, text } = layout({
    heading: paid ? "Your refund is on its way" : "Your ticket has been cancelled",
    paragraphs: [
      `Hi ${order.user.name.split(" ")[0]}, your order for ${order.event.title} has been ${paid ? "refunded" : "cancelled"}.`,
      ...(order.refundReason ? [`Reason: ${order.refundReason}.`] : []),
      ...(paid
        ? ["The money goes back to the card or account you paid with. Banks usually take 3 to 10 working days to show it."]
        : []),
      order.event.access === "PUBLIC" ? "The tickets from this order no longer work at the gate." : "The guest page from this order no longer works.",
    ],
    details: [
      ["Order", order.reference],
      ...(paid ? [["Amount", money(order.amountKobo)] as [string, string]] : []),
    ],
  });
  await sendEmail({
    to: order.user.email,
    subject: paid ? `Refund for ${order.event.title}` : `Cancelled: ${order.event.title}`,
    html,
    text,
  });
}

/** "You're a verified organizer": their events now go live without waiting, and they can be paid out. */
export async function sendOrganizerVerified(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } });
  if (!user) return;
  const { html, text } = layout({
    heading: "You're a verified organizer",
    paragraphs: [
      `Hi ${user.name.split(" ")[0]}, we've checked your details. Your profile and events now show the Verified organizer badge.`,
      "From now on your events go live as soon as you publish them, and your payout requests can be paid.",
    ],
    button: { label: "Open your dashboard", href: "/organizer" },
  });
  await sendEmail({ to: user.email, subject: "You're a verified organizer on Look4Event", html, text });
}

export async function sendApplicationReviewed(applicationId: string) {
  const app = await prisma.organizerApplication.findUnique({
    where: { id: applicationId },
    include: { user: { select: { email: true, name: true } } },
  });
  if (!app || app.status === "PENDING") return;
  const approved = app.status === "APPROVED";
  const { html, text } = layout({
    heading: approved ? "You can host events now" : "About your organizer application",
    paragraphs: approved
      ? [
          `Hi ${app.user.name.split(" ")[0]}, ${app.orgName} can now sell tickets on Look4Event.`,
          "Create your first event, upload the flyer and set your ticket prices. An admin checks each event before it goes live until we've verified you.",
        ]
      : [
          `Hi ${app.user.name.split(" ")[0]}, we couldn't approve the application for ${app.orgName} this time.`,
          ...(app.reviewNote ? [`Reason: ${app.reviewNote}`] : []),
          "You can update your details and apply again.",
        ],
    button: approved ? { label: "Create an event", href: "/organizer/events/new" } : { label: "Apply again", href: "/organizers/apply" },
  });
  await sendEmail({
    to: app.user.email,
    subject: approved ? "You can host events on Look4Event" : "Your Look4Event organizer application",
    html,
    text,
  });
}

/** Tells the organizer their event was approved or rejected; on approval, tells their followers too. */
export async function sendEventReviewed(eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: { organizer: { select: { id: true, email: true, name: true } } },
  });
  if (!event || event.status === "PENDING") return;
  const approved = event.status === "APPROVED";
  const { html, text } = layout({
    heading: approved ? `${event.title} is live` : `${event.title} wasn't approved`,
    paragraphs: approved
      ? ["Students can now find your event and buy tickets. Share the link everywhere: WhatsApp, Instagram, your class groups."]
      : [event.reviewNote ? `Reason: ${event.reviewNote}` : "Contact the Look4Event team for details."],
    button: approved
      ? { label: "Open your event", href: `/organizer/events/${event.id}` }
      : { label: "See details", href: `/organizer/events/${event.id}` },
  });
  await sendEmail({ to: event.organizer.email, subject: approved ? `Live: ${event.title}` : `Not approved: ${event.title}`, html, text });
  if (approved) await sendNewEventToFollowers(event.id);
}

async function sendNewEventToFollowers(eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      title: true,
      slug: true,
      venue: true,
      startsAt: true,
      cancelledAt: true,
      organizer: { select: { name: true, followers: { select: { follower: { select: { email: true, name: true } } } } } },
    },
  });
  if (!event || event.cancelledAt || event.startsAt < new Date()) return;
  for (const { follower } of event.organizer.followers) {
    const { html, text } = layout({
      heading: `New from ${event.organizer.name}: ${event.title}`,
      paragraphs: [`Hi ${follower.name.split(" ")[0]}, ${event.organizer.name} just announced a new event.`],
      details: [
        ["When", when(event.startsAt)],
        ["Where", event.venue],
      ],
      button: { label: "See the event", href: `/events/${event.slug}` },
      footer: `You get this because you follow ${event.organizer.name} on Look4Event. Unfollow from their page to stop.`,
    });
    await sendEmail({ to: follower.email, subject: `New event: ${event.title}`, html, text });
  }
}

/** Tells ticket holders that the date, time or venue changed. */
export async function sendEventChanged(eventId: string, changes: string[]) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { title: true, slug: true, venue: true, startsAt: true },
  });
  if (!event || !changes.length) return;
  const holders = await prisma.ticket.findMany({
    where: { eventId, voidedAt: null },
    distinct: ["userId"],
    select: { user: { select: { email: true, name: true } } },
  });
  for (const { user } of holders) {
    const { html, text } = layout({
      heading: `Update: ${event.title}`,
      paragraphs: [
        `Hi ${user.name.split(" ")[0]}, the organizer changed some details of an event you have tickets for.`,
        ...changes,
        "Your tickets still work. If you can no longer go, you can ask for a full refund (service fee included) from your ticket or Ticket history, any time before the event starts.",
      ],
      details: [
        ["When", when(event.startsAt)],
        ["Where", event.venue],
      ],
      button: { label: "See my tickets", href: "/tickets" },
    });
    await sendEmail({ to: user.email, subject: `Changed: ${event.title}`, html, text });
  }
}

/** A buyer asked for a refund: tell support (to review in admin) and confirm to the buyer. */
export async function sendRefundAskReceived(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { email: true, name: true } }, event: { select: { title: true, startsAt: true } } },
  });
  if (!o || o.refundAskStatus !== "PENDING") return;
  const amount = money(o.amountKobo);
  const toSupport = layout({
    heading: `Refund request: ${o.event.title}`,
    paragraphs: [`${o.user.name} asked for a refund after the event changed.`, ...(o.refundAskReason ? [`Reason: ${o.refundAskReason}`] : [])],
    details: [
      ["Buyer", `${o.user.name} <${o.user.email}>`],
      ["Order", o.reference],
      ["Amount", amount],
      ["Event starts", when(o.event.startsAt)],
    ],
    button: { label: "Approve or decline", href: "/admin/orders?status=ASKED" },
    footer: "Answer it before the event starts.",
  });
  await sendEmail({ to: SITE.supportEmail, subject: `[Refund request] ${o.event.title}: ${o.user.name}`, ...toSupport, replyTo: o.user.email });
  const toBuyer = layout({
    heading: "We've got your refund request",
    paragraphs: [
      `Hi ${o.user.name.split(" ")[0]}, we've received your request for a refund for ${o.event.title}. We'll email you our answer, usually within a day.`,
      "Your tickets keep working until then, in case you still decide to go.",
    ],
    details: [
      ["Order", o.reference],
      ["Amount", amount],
    ],
    button: { label: "Ticket history", href: "/tickets/history" },
  });
  await sendEmail({ to: o.user.email, subject: `Refund request received: ${o.event.title}`, ...toBuyer });
}

/** The buyer's refund request was declined. */
export async function sendRefundAskDeclined(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    include: { user: { select: { email: true, name: true } }, event: { select: { title: true } } },
  });
  if (!o || o.refundAskStatus !== "DECLINED") return;
  const { html, text } = layout({
    heading: "About your refund request",
    paragraphs: [
      `Hi ${o.user.name.split(" ")[0]}, we couldn't approve your refund for ${o.event.title}.`,
      ...(o.refundAskNote ? [`Reason: ${o.refundAskNote}`] : []),
      "Your tickets still work. If you can't go, you can send them to a friend for free from the ticket page.",
    ],
    details: [["Order", o.reference]],
    button: { label: "My tickets", href: "/tickets" },
  });
  await sendEmail({ to: o.user.email, subject: `Your refund request: ${o.event.title}`, html, text });
}

export async function sendTicketTransferred(transferId: string) {
  const t = await prisma.ticketTransfer.findUnique({
    where: { id: transferId },
    include: {
      fromUser: { select: { name: true, email: true } },
      toUser: { select: { name: true, email: true } },
      ticket: { select: { code: true, event: { select: { title: true, startsAt: true, venue: true } }, ticketType: { select: { name: true } } } },
    },
  });
  if (!t) return;
  const ev = t.ticket.event;
  const toMail = layout({
    heading: `${t.fromUser.name} sent you a ticket`,
    paragraphs: [`Hi ${t.toUser.name.split(" ")[0]}, you have a ${t.ticket.ticketType.name} ticket for ${ev.title}.`],
    details: [
      ["When", when(ev.startsAt)],
      ["Where", ev.venue],
      ["Ticket code", t.ticket.code],
    ],
    button: { label: "Show my ticket", href: `/tickets/${t.ticket.code}` },
  });
  await sendEmail({ to: t.toUser.email, subject: `Your ticket for ${ev.title}`, ...toMail });
  const fromMail = layout({
    heading: "Ticket sent",
    paragraphs: [
      `You sent your ${t.ticket.ticketType.name} ticket for ${ev.title} to ${t.toUser.name} (${t.toUser.email}).`,
      "The old QR code no longer works. If you didn't do this, change your password and contact us straight away.",
    ],
  });
  await sendEmail({ to: t.fromUser.email, subject: `You sent a ticket for ${ev.title}`, ...fromMail });
}

export async function sendStaffAdded(eventId: string, userId: string) {
  const [event, user] = await Promise.all([
    prisma.event.findUnique({ where: { id: eventId }, select: { id: true, title: true, startsAt: true, organizer: { select: { name: true } } } }),
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } }),
  ]);
  if (!event || !user) return;
  const { html, text } = layout({
    heading: `You're on the door for ${event.title}`,
    paragraphs: [
      `${event.organizer.name} added you as door staff. You can scan guests' tickets for this event from your Look4Event account.`,
      "Before the event, open the scanner once with internet and tap “Download guest list”, so scanning keeps working if the network drops at the gate.",
    ],
    details: [["When", when(event.startsAt)]],
    button: { label: "Open the scanner", href: `/organizer/events/${event.id}/scan` },
  });
  await sendEmail({ to: user.email, subject: `Door staff: ${event.title}`, html, text });
}

export async function sendSupportRequest(requestId: string) {
  const r = await prisma.supportRequest.findUnique({ where: { id: requestId } });
  if (!r) return;
  const { html, text } = layout({
    heading: `Help request: ${r.topic.toLowerCase()}`,
    paragraphs: [r.message],
    details: [
      ["From", `${r.name} <${r.email}>`],
      ...(r.reference ? [["Order reference", r.reference] as [string, string]] : []),
    ],
    button: { label: "Open in admin", href: "/admin/support" },
    footer: "Reply to this email to answer them directly.",
  });
  await sendEmail({ to: SITE.supportEmail, subject: `[Help] ${r.topic}: ${r.name}`, html, text, replyTo: r.email });
}

export async function sendPayoutRecorded(payoutId: string) {
  const p = await prisma.payout.findUnique({ where: { id: payoutId }, include: { organizer: { select: { email: true, name: true } } } });
  if (!p) return;
  const { html, text } = layout({
    heading: `We've paid you ${money(p.amountKobo)}`,
    paragraphs: [`Hi ${p.organizer.name.split(" ")[0]}, a payout for your ticket sales has been sent to your bank account.`],
    details: [
      ["Amount", money(p.amountKobo)],
      ...(p.reference ? [["Reference", p.reference] as [string, string]] : []),
      ...(p.note ? [["Note", p.note] as [string, string]] : []),
    ],
    button: { label: "See your earnings", href: "/organizer/payouts" },
  });
  await sendEmail({ to: p.organizer.email, subject: `Payout sent: ${money(p.amountKobo)}`, html, text });
}

/** A withdrawal was sent, arrived, or failed. Also tells the organizer if they didn't make it (stolen login). */
export async function sendWithdrawalUpdate(payoutId: string) {
  const p = await prisma.payout.findUnique({ where: { id: payoutId }, include: { organizer: { select: { email: true, name: true } } } });
  if (!p || p.kind !== "WITHDRAWAL") return;
  const first = p.organizer.name.split(" ")[0];
  const amount = money(p.amountKobo);
  const reason = p.failureReason ? ` Reason: ${p.failureReason.replace(/\.$/, "")}.` : "";
  const [subject, heading, para] =
    p.status === "SUCCESS"
      ? [`Payout sent: ${amount}`, `${amount} has been sent to your bank`, `Hi ${first}, we've sent your payout to your bank account. Most banks show it within minutes; some take a few hours.`]
      : p.status === "PENDING"
        ? [
            `Payout requested: ${amount}`,
            `We've got your payout request for ${amount}`,
            `Hi ${first}, we'll send it to your bank account within ${PAYOUT_PROMISE_HOURS} hours, often sooner, and email you as soon as it's sent.`,
          ]
        : p.status === "REVERSED"
          ? [`Payout returned: ${amount}`, `Your bank sent back the payout of ${amount}`, `Hi ${first}, the money is back in your Look4Event balance. Check your bank account details, then request it again.${reason}`]
          : [`Payout request declined: ${amount}`, `Your payout request for ${amount} wasn't sent`, `Hi ${first}, the money is back in your Look4Event balance, so you can request it again.${reason}`];
  const { html, text } = layout({
    heading,
    paragraphs: [para, "If you didn't ask for this payout, change your password now and contact Look4Event support."],
    details: [
      ["Amount", amount],
      ...(p.note ? [["Account", p.note.replace(/^To /, "")] as [string, string]] : []),
      ...(p.status === "SUCCESS" && p.reference ? [["Transfer reference", p.reference] as [string, string]] : []),
    ],
    button: { label: "See your earnings", href: "/organizer/payouts" },
  });
  await sendEmail({ to: p.organizer.email, subject, html, text });
}

/**
 * A new payout request: tell the admins (through the support inbox, like refund requests) so someone sends it.
 * It also shows in admins' notifications and on the Payouts tab.
 */
export async function sendWithdrawalRequestToAdmins(payoutId: string) {
  const p = await prisma.payout.findUnique({
    where: { id: payoutId },
    include: { organizer: { select: { name: true, email: true, role: true, organizerVerifiedAt: true } } },
  });
  if (!p || p.kind !== "WITHDRAWAL" || p.status !== "PENDING") return;
  const amount = money(p.amountKobo);
  const verified = isVerifiedOrganizer(p.organizer);
  const { html, text } = layout({
    heading: `Payout request: ${amount}`,
    paragraphs: [
      `${p.organizer.name} asked to be paid ${amount}. Send it by bank transfer, then tap Mark paid on the Payouts page so they're told it's been sent.`,
      ...(verified ? [] : ["They aren't verified yet: verify them (call or WhatsApp, check the bank account name) before paying."]),
    ],
    details: [
      ["Organizer", `${p.organizer.name} <${p.organizer.email}>`],
      ["Amount", amount],
      ...(p.note ? [["Account", p.note.replace(/^To /, "")] as [string, string]] : []),
    ],
    button: { label: "Open payout requests", href: "/admin/payouts#requests" },
    footer: `Organizers are told they'll be paid within ${PAYOUT_PROMISE_HOURS} hours.`,
  });
  await sendEmail({ to: SITE.supportEmail, subject: `[Payout request] ${amount} for ${p.organizer.name}`, html, text, replyTo: p.organizer.email });
}

/** The payout bank account was added or changed (so the owner notices if it wasn't them). */
export async function sendPayoutAccountChanged(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { payoutAccount: true } });
  const a = user?.payoutAccount;
  if (!user || !a) return;
  const { html, text } = layout({
    heading: "Your payout bank account was changed",
    paragraphs: [
      `Hi ${user.name.split(" ")[0]}, payouts will now go to the account below. We may call you before the first payout to it.`,
      "If you didn't make this change, change your password now and contact Look4Event support straight away.",
    ],
    details: [
      ["Bank", a.bankName],
      ["Account", `••••${a.accountNumber.slice(-4)} (${a.accountName})`],
    ],
    button: { label: "Check your payout settings", href: "/organizer/payouts" },
  });
  await sendEmail({ to: user.email, subject: "Your payout bank account was changed", html, text });
}
