import { randomInt } from "crypto";
import { prisma } from "./db";
import { UserError } from "./api";
import { invitePath, newRowId, tokenHashFor } from "./guest-tokens";
import { ACCESS_CODE_PATTERN, normalizeAccessCode, normalizeEmail, sendInviteEmail } from "./guests";
import { sendGuestConfirmation } from "./guest-emails";
import { hasEnded } from "./format";
import { later } from "./later";
import { sendRefundNotice } from "./notify";
import { refundOrder } from "./tickets";

/** Organizer tools for private and code-only events: invite links, the shared link, access codes and the guest list. */

export const MAX_INVITES_PER_EVENT = 2000;
export const MAX_INVITES_PER_PASTE = 200;
export const MAX_CODES_PER_EVENT = 30;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Emails pasted any old way: one per line, commas, semicolons, "Name <a@b.com>". */
export function parseEmails(raw: string) {
  const found = raw.match(/[^\s<>,;"']+@[^\s<>,;"']+/g) ?? [];
  const emails = [...new Set(found.map(normalizeEmail).filter((e) => EMAIL.test(e) && e.length <= 200))];
  return emails;
}

// ---------- Personal invites ----------

export type InviteView = {
  id: string;
  email: string;
  status: "ACTIVE" | "USED" | "CANCELLED";
  sentAt: string | null;
  createdAt: string;
  link: string;
  registered: boolean;
};

export async function listInvites(eventId: string): Promise<InviteView[]> {
  const [invites, regs] = await Promise.all([
    prisma.eventInvite.findMany({ where: { eventId, kind: "PERSONAL", status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" } }),
    prisma.registration.findMany({ where: { eventId, status: "CONFIRMED" }, select: { email: true } }),
  ]);
  const registered = new Set(regs.map((r) => r.email));
  return invites.map((i) => ({
    id: i.id,
    email: i.email ?? "",
    status: i.status as InviteView["status"],
    sentAt: i.sentAt?.toISOString() ?? null,
    createdAt: i.createdAt.toISOString(),
    link: invitePath(i.id),
    registered: registered.has(i.email ?? ""),
  }));
}

async function createPersonalInvite(eventId: string, email: string) {
  const id = newRowId();
  return prisma.eventInvite.create({ data: { id, eventId, kind: "PERSONAL", email, tokenHash: tokenHashFor("invite", id) } });
}

/** Adds personal invites; emails that already have a working invite or are registered are skipped. */
export async function addInvites(eventId: string, emails: string[], send: boolean) {
  if (!emails.length) throw new UserError("Add at least one email address");
  if (emails.length > MAX_INVITES_PER_PASTE) throw new UserError(`Add up to ${MAX_INVITES_PER_PASTE} emails at a time`);
  const [existing, regs, total] = await Promise.all([
    prisma.eventInvite.findMany({ where: { eventId, kind: "PERSONAL", status: { not: "CANCELLED" }, email: { in: emails } }, select: { email: true } }),
    prisma.registration.findMany({ where: { eventId, email: { in: emails } }, select: { email: true } }),
    prisma.eventInvite.count({ where: { eventId, kind: "PERSONAL" } }),
  ]);
  const skip = new Set([...existing.map((e) => e.email), ...regs.map((r) => r.email)]);
  const fresh = emails.filter((e) => !skip.has(e));
  if (total + fresh.length > MAX_INVITES_PER_EVENT) throw new UserError(`An event can have up to ${MAX_INVITES_PER_EVENT} invites`);
  const created: { id: string }[] = [];
  for (const email of fresh) created.push(await createPersonalInvite(eventId, email));
  if (send) later(async () => {
    for (const i of created) await sendInviteEmail(i.id);
  });
  return { added: created.length, skipped: emails.length - fresh.length };
}

/** Resend, replace (new link; the old one stops working) or cancel one personal invite. */
export async function changeInvite(eventId: string, inviteId: string, action: "resend" | "replace" | "cancel") {
  const invite = await prisma.eventInvite.findFirst({ where: { id: inviteId, eventId, kind: "PERSONAL" } });
  if (!invite || invite.status === "CANCELLED") throw new UserError("Invite not found", 404);
  if (invite.status === "USED" && action !== "resend") throw new UserError("This guest has registered. Remove them from the guest list instead.");
  if (action === "resend") {
    if (invite.status === "USED") throw new UserError("This guest has already registered. Resend their guest link from the guest list.");
    if (!(await sendInviteEmail(invite.id))) throw new UserError("We couldn't send the email just now. Try again in a minute.", 502);
    return;
  }
  await prisma.eventInvite.update({ where: { id: invite.id }, data: { status: "CANCELLED" } });
  if (action === "replace") {
    const fresh = await createPersonalInvite(eventId, invite.email!);
    if (invite.sentAt) later(() => sendInviteEmail(fresh.id));
  }
}

// ---------- The shared link ----------

export type SharedLinkView = { id: string; link: string; on: boolean } | null;

const latestShared = (eventId: string) =>
  prisma.eventInvite.findFirst({ where: { eventId, kind: "SHARED" }, orderBy: { createdAt: "desc" } });

export async function sharedLink(eventId: string): Promise<SharedLinkView> {
  const link = await latestShared(eventId);
  return link ? { id: link.id, link: invitePath(link.id), on: link.status === "ACTIVE" } : null;
}

async function newSharedLink(eventId: string) {
  const id = newRowId();
  await prisma.eventInvite.create({ data: { id, eventId, kind: "SHARED", tokenHash: tokenHashFor("invite", id) } });
}

/** create: the first link. replace: a new link, the old stops working. off / on: switch the current link. */
export async function changeSharedLink(eventId: string, action: "create" | "replace" | "off" | "on") {
  const current = await latestShared(eventId);
  if (action === "create" || !current) {
    if (!current) await newSharedLink(eventId);
  } else if (action === "replace") {
    await prisma.eventInvite.updateMany({ where: { eventId, kind: "SHARED", status: "ACTIVE" }, data: { status: "CANCELLED" } });
    await newSharedLink(eventId);
  } else {
    await prisma.eventInvite.update({ where: { id: current.id }, data: { status: action === "on" ? "ACTIVE" : "CANCELLED" } });
  }
  return sharedLink(eventId);
}

// ---------- Access codes ----------

export type AccessCodeView = { id: string; code: string; maxUses: number | null; endsAt: string | null; active: boolean; used: number };

export async function listAccessCodes(eventId: string): Promise<AccessCodeView[]> {
  const codes = await prisma.accessCode.findMany({
    where: { eventId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { registrations: { where: { status: "CONFIRMED" } } } } },
  });
  return codes.map((c) => ({
    id: c.id,
    code: c.code,
    maxUses: c.maxUses,
    endsAt: c.endsAt?.toISOString() ?? null,
    active: c.active,
    used: c._count.registrations,
  }));
}

/** Letters and digits that can't be mixed up when read aloud or copied by hand (no 0/O, 1/I/L). */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateAccessCode(length = 8) {
  return Array.from({ length }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
}

export async function createAccessCode(eventId: string, input: { code?: string | null; maxUses?: number | null; endsAt?: Date | null }) {
  const count = await prisma.accessCode.count({ where: { eventId } });
  if (count >= MAX_CODES_PER_EVENT) throw new UserError(`An event can have up to ${MAX_CODES_PER_EVENT} codes`);
  if (input.endsAt && input.endsAt <= new Date()) throw new UserError("Choose an end time in the future");
  const typed = input.code ? normalizeAccessCode(input.code) : "";
  if (typed && !ACCESS_CODE_PATTERN.test(typed)) throw new UserError("Codes are 3 to 20 letters, numbers or dashes");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = typed || generateAccessCode();
    const taken = await prisma.accessCode.findUnique({ where: { eventId_code: { eventId, code } }, select: { id: true } });
    if (taken) {
      if (typed) throw new UserError(`This event already has the code ${code}`);
      continue;
    }
    return prisma.accessCode.create({ data: { eventId, code, maxUses: input.maxUses ?? null, endsAt: input.endsAt ?? null } });
  }
  throw new UserError("Couldn't make a new code. Try again.");
}

export async function setAccessCodeActive(eventId: string, codeId: string, active: boolean) {
  const n = await prisma.accessCode.updateMany({ where: { id: codeId, eventId }, data: { active } });
  if (n.count === 0) throw new UserError("Code not found", 404);
}

/** Only unused codes can be deleted, so the guest list keeps showing which code each guest used. */
export async function deleteAccessCode(eventId: string, codeId: string) {
  const code = await prisma.accessCode.findFirst({ where: { id: codeId, eventId }, include: { _count: { select: { registrations: true } } } });
  if (!code) throw new UserError("Code not found", 404);
  if (code._count.registrations > 0) throw new UserError("Guests have used this code, so it can't be deleted. Switch it off instead.", 409);
  await prisma.accessCode.delete({ where: { id: code.id } });
}

// ---------- Guest list ----------

export type GuestView = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: "CONFIRMED" | "REMOVED";
  createdAt: string;
  via: string;
  ticket: string;
  /** What they paid, service fee included; 0 for a free place. */
  paidKobo: number;
};

export async function listGuests(eventId: string): Promise<GuestView[]> {
  const regs = await prisma.registration.findMany({
    where: { eventId },
    orderBy: { createdAt: "desc" },
    include: { invite: { select: { kind: true } }, accessCode: { select: { code: true } }, ticketType: { select: { name: true } }, order: { select: { amountKobo: true } } },
  });
  return regs.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    status: r.status as GuestView["status"],
    createdAt: r.createdAt.toISOString(),
    via: r.accessCode ? `Code ${r.accessCode.code}` : r.invite?.kind === "SHARED" ? "Shared link" : r.invite ? "Personal invite" : "",
    ticket: r.ticketType.name,
    paidKobo: r.order?.amountKobo ?? 0,
  }));
}

/**
 * Removes a guest: their guest page stops working at once and their place frees up. Someone who paid is refunded in
 * full (which is what ends their access), so that's only possible until the event ends.
 */
export async function removeGuest(eventId: string, registrationId: string) {
  const paid = await prisma.registration.findFirst({
    where: { id: registrationId, eventId, status: "CONFIRMED", orderId: { not: null } },
    select: { orderId: true, event: { select: { startsAt: true, endsAt: true, cancelledAt: true } } },
  });
  if (paid) {
    if (paid.event.cancelledAt) throw new UserError("This event is cancelled, so everyone who paid is being refunded already.");
    if (hasEnded(paid.event)) throw new UserError("This event has ended, so guests who paid can't be removed.");
    const orderId = paid.orderId!;
    await refundOrder(orderId, "The organizer removed you from the guest list");
    later(() => sendRefundNotice(orderId));
    return;
  }
  await prisma.$transaction(async (tx) => {
    const reg = await tx.registration.findFirst({ where: { id: registrationId, eventId } });
    if (!reg) throw new UserError("Guest not found", 404);
    const n = await tx.registration.updateMany({ where: { id: reg.id, status: "CONFIRMED" }, data: { status: "REMOVED", removedAt: new Date() } });
    if (n.count === 0) return;
    await tx.$executeRaw`UPDATE "TicketType" SET "sold" = GREATEST(0, "sold" - 1) WHERE "id" = ${reg.ticketTypeId}`;
  });
}

export async function resendGuestLink(eventId: string, registrationId: string) {
  const reg = await prisma.registration.findFirst({ where: { id: registrationId, eventId, status: "CONFIRMED" }, select: { id: true } });
  if (!reg) throw new UserError("Guest not found", 404);
  if (!(await sendGuestConfirmation(reg.id))) throw new UserError("We couldn't send the email just now. Try again in a minute.", 502);
}

/** The guest list as CSV, for spreadsheets. Cells that could run as formulas are escaped. */
export function guestsCsv(guests: GuestView[]) {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [
    ["Name", "Email", "Phone", "Status", "Registered (Lagos time)", "Came through", "Ticket", "Paid (naira)"],
    ...guests.map((g) => [
      g.name,
      g.email,
      g.phone ?? "",
      g.status === "CONFIRMED" ? "Registered" : "Removed",
      new Date(g.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos" }),
      g.via,
      g.ticket,
      String(g.paidKobo / 100),
    ]),
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

