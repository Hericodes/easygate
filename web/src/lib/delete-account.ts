import { createHash, randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { isAdmin } from "./auth";
import { DELETED_NAME, deletedEmail, isDeletedEmail } from "./deleted-account";
import { layout, sendEmail } from "./email";
import { notEndedWhere } from "./events";
import { money } from "./format";
import { deleteImages, imageIdFromUrl, imageUrl } from "./images";
import { later } from "./later";
import { balanceFor } from "./payouts";
import { MIN_WITHDRAWAL_KOBO } from "./pricing";
import { enforce } from "./rate-limit";
import { SITE } from "./site";
import { maskEmail } from "./withdrawal-pin";

/**
 * "Delete my account". Orders, tickets and payouts are financial records (and other people's events depend on
 * them), so the account's row stays, emptied of everything that says who it was: name, email, phone, photo, bio,
 * password, Google link, bank account, PIN, follows and saved events. Nobody can log in to it again, and the
 * email address can be used for a new account.
 *
 * It waits while money or other people's tickets depend on the account (see `blockers`).
 */

export const CODE_MINUTES = 10;
const PAYMENT_WAIT_MS = 60 * 60e3; // a payment started in the last hour may still come through

type Db = Prisma.TransactionClient;
export type Blocker = { text: string; href: string; label: string };
export type DeletionCheck = { method: "password" | "code"; email: string; blockers: Blocker[]; warnings: string[] };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function checkAccount(userId: string, db: Db): Promise<{ blockers: Blocker[]; warnings: string[] }> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true, email: true, emailVerifiedAt: true } });
  const help = { href: "/help", label: "Contact us" };
  if (isAdmin(user)) {
    return { blockers: [{ text: "This is an admin account. Ask the super admin to remove your admin role first.", ...help }], warnings: [] };
  }
  const notEnded = notEndedWhere();
  const [paying, refunds, liveEvents, buyersRefunds, balance, tickets, registrations] = await Promise.all([
    db.order.count({
      where: { userId, amountKobo: { gt: 0 }, status: { in: ["PENDING", "EXPIRED"] }, createdAt: { gt: new Date(Date.now() - PAYMENT_WAIT_MS) } },
    }),
    db.order.count({ where: { userId, OR: [{ status: "REFUND_PENDING" }, { status: "PAID", refundAskStatus: "PENDING" }] } }),
    db.event.count({ where: { AND: [{ organizerId: userId, cancelledAt: null, status: { in: ["APPROVED", "PENDING"] } }, notEnded] } }),
    db.order.count({ where: { event: { organizerId: userId }, OR: [{ status: "REFUND_PENDING" }, { status: "PAID", refundAskStatus: "PENDING" }] } }),
    balanceFor(userId, db),
    db.ticket.count({ where: { userId, voidedAt: null, checkedInAt: null, event: { AND: [{ cancelledAt: null }, notEnded] } } }),
    db.registration.count({
      where: { ...ownRegistrations(userId, user), status: "CONFIRMED", event: { AND: [{ cancelledAt: null }, notEnded] } },
    }),
  ]);

  const blockers: Blocker[] = [];
  const earnings = { href: "/organizer/payouts", label: "Open earnings" };
  if (paying) {
    blockers.push({ text: "You started a payment in the last hour. Finish it, or come back in an hour in case the money is still on its way.", href: "/tickets/history", label: "Open order history" });
  }
  if (refunds) blockers.push({ text: `You have ${plural(refunds, "refund")} in progress. Wait until it's finished, so your money reaches you.`, href: "/tickets/history", label: "Open order history" });
  if (liveEvents) blockers.push({ text: `You have ${plural(liveEvents, "event")} that ${liveEvents === 1 ? "hasn't" : "haven't"} ended. Cancel ${liveEvents === 1 ? "it" : "them"}, or wait until ${liveEvents === 1 ? "it ends" : "they end"}.`, href: "/organizer", label: "Open your events" });
  if (buyersRefunds) blockers.push({ text: `${plural(buyersRefunds, "refund")} for your events ${buyersRefunds === 1 ? "is" : "are"} still in progress.`, ...help });
  if (balance.pendingKobo > 0) blockers.push({ text: `Your withdrawal of ${money(balance.pendingKobo)} hasn't been paid yet.`, ...earnings });
  if (balance.balanceKobo >= MIN_WITHDRAWAL_KOBO) blockers.push({ text: `You still have ${money(balance.balanceKobo)} in earnings. Withdraw it first.`, ...earnings });
  if (balance.balanceKobo < 0) blockers.push({ text: `Your earnings are ${money(-balance.balanceKobo)} below zero because of refunds. Contact us to settle it.`, ...help });

  const warnings: string[] = [];
  const entries = tickets + registrations;
  if (entries) {
    warnings.push(
      `You'll lose access to ${plural(entries, "ticket or registration", "tickets or registrations")} for events that haven't ended, with no refund.${tickets ? " You can send tickets to a friend first." : ""}`,
    );
  }
  if (balance.balanceKobo > 0 && balance.balanceKobo < MIN_WITHDRAWAL_KOBO) {
    warnings.push(`You'll give up the ${money(balance.balanceKobo)} left in your earnings. It's below the smallest withdrawal (${money(MIN_WITHDRAWAL_KOBO)}).`);
  }
  return { blockers, warnings };
}

/** Registrations for private and code-only events that are this person's (by email only once it's confirmed). */
const ownRegistrations = (userId: string, user: { email: string; emailVerifiedAt: Date | null }): Prisma.RegistrationWhereInput => ({
  OR: [{ userId }, ...(user.emailVerifiedAt ? [{ email: user.email.toLowerCase() }] : [])],
});

/** What the screen needs: how the person proves it's them, what has to happen first, and what they'll lose. */
export async function deletionCheck(userId: string): Promise<DeletionCheck> {
  const [user, check] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } }),
    checkAccount(userId, prisma),
  ]);
  return { method: user.passwordHash ? "password" : "code", email: maskEmail(user.email), ...check };
}

const KIND = "DELETE_ACCOUNT"; // AuthToken.kind
const hashCode = (userId: string, code: string) => createHash("sha256").update(`delete:${userId}:${code}`).digest("hex");

/** For accounts without a password (Google): emails a 6-digit code. Returns where it went, partly hidden. */
export async function sendDeletionCode(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
  if (user.passwordHash) throw new UserError("Type your password instead");
  const { blockers } = await checkAccount(userId, prisma);
  if (blockers.length) throw new UserError(blockers[0].text, 409);
  await enforce(`delete-code:${userId}`, 3, 900, "We've sent a few codes already. Wait 15 minutes before asking for another.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, kind: KIND } }), // only the newest code works
    prisma.authToken.create({
      data: { userId, kind: KIND, email: user.email, tokenHash: hashCode(userId, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60e3) },
    }),
  ]);
  const { html, text } = layout({
    heading: `Your code: ${code}`,
    paragraphs: [
      "Type this code on Look4Event to delete your account for good.",
      `It works for the next ${CODE_MINUTES} minutes. Don't share it with anyone.`,
    ],
    footer: "Didn't ask for this? Your account is safe as long as nobody else gets this code. Someone may be logged in to your account, so contact Look4Event support.",
  });
  if (!(await sendEmail({ to: user.email, subject: `${code} is your code to delete your account`, html, text }))) {
    throw new UserError("We couldn't send the email just now. Try again in a minute.", 502);
  }
  return maskEmail(user.email);
}

async function prove(userId: string, proof: { password?: string; code?: string }) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
  if (user.passwordHash) {
    if (!proof.password) throw new UserError("Type your password");
    await enforce(`delete-password:${userId}`, 5, 900, "Too many tries. Try again in 15 minutes.");
    if (!(await bcrypt.compare(proof.password, user.passwordHash))) throw new UserError("That password is wrong");
    return;
  }
  const code = (proof.code ?? "").replace(/\D/g, "");
  if (code.length !== 6) throw new UserError("Type the 6-digit code from the email");
  await enforce(`delete-code-try:${userId}`, 5, 900, "Too many tries. Try again in 15 minutes.");
  const row = await prisma.authToken.findUnique({ where: { tokenHash: hashCode(userId, code) } });
  if (!row || row.userId !== userId || row.kind !== KIND || row.expiresAt < new Date() || row.email !== user.email) {
    throw new UserError("That code isn't right, or it has expired. Check the latest email from us, or ask for a new code.");
  }
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces whole names and addresses inside a log entry's text or details. */
function scrubber(words: (string | null | undefined)[]) {
  const list = [...new Set(words.map((w) => w?.trim()).filter((w): w is string => Boolean(w && w.length > 1)))].sort((a, b) => b.length - a.length);
  if (!list.length) return <T>(v: T): T => v;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const scrub = (v: unknown): unknown => {
    if (typeof v === "string") return v.replace(re, DELETED_NAME);
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)]));
    return v;
  };
  return scrub as <T>(v: T) => T;
}

/** Takes the person's name out of the activity log entries about them or by them. The entries themselves stay. */
async function scrubLog(tx: Db, userId: string, scrub: <T>(v: T) => T) {
  const [payouts, applications, support, gifts] = await Promise.all([
    tx.payout.findMany({ where: { organizerId: userId }, select: { id: true } }),
    tx.organizerApplication.findMany({ where: { userId }, select: { id: true } }),
    tx.supportRequest.findMany({ where: { userId }, select: { id: true } }),
    tx.ticketTransfer.findMany({ where: { toUserId: userId }, select: { ticketId: true } }),
  ]);
  const ids = (rows: { id: string }[]) => ({ in: rows.map((r) => r.id) });
  const rows = await tx.auditLog.findMany({
    where: {
      OR: [
        { actorId: userId },
        { targetType: "USER", targetId: userId },
        { targetType: "PAYOUT", targetId: ids(payouts) },
        { targetType: "APPLICATION", targetId: ids(applications) },
        { targetType: "SUPPORT", targetId: ids(support) },
        { targetType: "TICKET", targetId: { in: gifts.map((g) => g.ticketId) } },
      ],
    },
    select: { id: true, action: true, summary: true, detail: true },
  });
  for (const r of rows) {
    // Bank accounts they used before have other names on them, so the whole line goes.
    const summary = r.action === "PAYOUT_ACCOUNT_SAVED" ? "Set payout account" : scrub(r.summary);
    const detail = scrub(r.detail);
    if (summary !== r.summary || JSON.stringify(detail) !== JSON.stringify(r.detail)) {
      await tx.auditLog.update({ where: { id: r.id }, data: { summary, ...(detail === null ? {} : { detail: detail as Prisma.InputJsonValue }) } });
    }
  }
}

/** Deletes the account for good. Throws (and changes nothing) if the proof is wrong or something has to happen first. */
export async function deleteAccount(userId: string, proof: { password?: string; code?: string }) {
  const before = await checkAccount(userId, prisma);
  if (before.blockers.length) throw new UserError(before.blockers[0].text, 409);
  await prove(userId, proof);

  const gone = await prisma.$transaction(
    async (tx) => {
      // The same lock as a withdrawal request, then the row itself: new orders and events for this account wait
      // until we're done, so the check below can't be out of date.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`withdraw:${userId}`}))`;
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { applications: { select: { orgName: true } }, payoutAccount: { select: { accountName: true } }, withdrawalPin: { select: { email: true } } },
      });
      if (isDeletedEmail(user.email)) throw new UserError("This account is already deleted", 409);
      const { blockers } = await checkAccount(userId, tx);
      if (blockers.length) throw new UserError(blockers[0].text, 409);

      await scrubLog(
        tx,
        userId,
        scrubber([user.name, user.email, user.withdrawalPin?.email, user.payoutAccount?.accountName, ...user.applications.map((a) => a.orgName)]),
      );

      // Drafts nobody can see (rejected, or waiting for the hosting fee) can never go live now.
      await tx.event.updateMany({
        where: { organizerId: userId, cancelledAt: null, status: { in: ["UNPAID", "REJECTED"] } },
        data: { cancelledAt: new Date(), cancelReason: "The organizer closed their account" },
      });
      // Payout notes name the bank account's owner: "To GTBank ••••1234 (NAME)". Notes an admin typed can say anything.
      await tx.$executeRaw`UPDATE "Payout" SET "note" = regexp_replace("note", '\\s*\\(.*\\)\\s*$', '') WHERE "organizerId" = ${userId} AND "kind" = 'WITHDRAWAL'`;
      await tx.payout.updateMany({ where: { organizerId: userId, kind: "MANUAL" }, data: { note: null } });

      // Guest lists of private and code-only events.
      const regs = await tx.registration.findMany({ where: ownRegistrations(userId, user), select: { id: true, inviteId: true } });
      const regIds = regs.map((r) => r.id);
      const inviteIds = regs.map((r) => r.inviteId).filter((i): i is string => Boolean(i));
      if (regIds.length) {
        await tx.guestEmail.updateMany({ where: { registrationId: { in: regIds }, status: { in: ["PENDING", "FAILED"] } }, data: { status: "SKIPPED", lastError: null } });
        for (const id of regIds) {
          await tx.registration.update({ where: { id }, data: { name: DELETED_NAME, email: deletedEmail(id), phone: null, userId: null } });
        }
      }
      const invites = await tx.eventInvite.findMany({
        where: {
          kind: "PERSONAL",
          OR: [{ id: { in: inviteIds } }, ...(user.emailVerifiedAt ? [{ email: user.email.toLowerCase() }] : [])],
        },
        select: { id: true },
      });
      for (const { id } of invites) await tx.eventInvite.update({ where: { id }, data: { email: deletedEmail(id) } });
      if (user.emailVerifiedAt) await tx.ticketLookup.deleteMany({ where: { email: user.email.toLowerCase() } });

      // Help messages are kept for a while (see the privacy policy), without who sent them.
      await tx.supportRequest.updateMany({
        where: { OR: [{ userId }, ...(user.emailVerifiedAt ? [{ email: user.email }] : [])] },
        data: { name: DELETED_NAME, email: deletedEmail(userId), userId: null },
      });
      await tx.follow.deleteMany({ where: { OR: [{ followerId: userId }, { organizerId: userId }] } });
      await tx.savedEvent.deleteMany({ where: { userId } });
      await tx.eventStaff.deleteMany({ where: { userId } });
      await tx.organizerApplication.deleteMany({ where: { userId } });
      await tx.payoutAccount.deleteMany({ where: { userId } });
      await tx.withdrawalPin.deleteMany({ where: { userId } });
      await tx.authToken.deleteMany({ where: { userId } });
      await tx.rateLimit.deleteMany({ where: { key: `login:${user.email}` } });
      await tx.user.update({
        where: { id: userId },
        data: {
          name: DELETED_NAME,
          email: deletedEmail(userId),
          emailVerifiedAt: null,
          passwordHash: null,
          googleId: null,
          role: "STUDENT",
          organizerVerifiedAt: null,
          verificationRequestedAt: null,
          campus: null,
          phone: null,
          avatarUrl: null,
          bio: null,
          sessionVersion: { increment: 1 }, // logs it out everywhere
        },
      });
      return { name: user.name, email: user.email };
    },
    { maxWait: 10_000, timeout: 30_000 },
  );

  await audit({ actorId: userId, action: "ACCOUNT_DELETED", targetType: "USER", targetId: userId, summary: "Deleted their own account" });
  // Done after the response: the account is already gone if a picture can't be removed.
  later(() => deletePictures(userId));
  later(async () => {
    const { html, text } = layout({
      heading: "Your account is deleted",
      paragraphs: [
        `Hi ${gone.name.split(" ")[0]}, your Look4Event account is gone, and your name, email, phone number, photo and bank details are removed from it.`,
        "We keep records of payments for tax and accounting, without your name. This is the last email about this account. You're welcome to sign up again any time.",
      ],
      footer: `Didn't do this? Write to ${SITE.supportEmail} straight away.`,
    });
    await sendEmail({ to: gone.email, subject: "Your Look4Event account is deleted", html, text });
  });
}

/** Removes the profile photo, and flyers that aren't on any event (past events keep theirs). */
async function deletePictures(userId: string) {
  const images = await prisma.image.findMany({ where: { uploaderId: userId }, select: { id: true, kind: true } });
  const flyers = images.filter((i) => i.kind === "FLYER").map((i) => i.id);
  const used = flyers.length
    ? await prisma.event.findMany({ where: { imageUrl: { in: flyers.map(imageUrl) } }, select: { imageUrl: true } })
    : [];
  const usedIds = new Set(used.map((e) => imageIdFromUrl(e.imageUrl)));
  await deleteImages(images.filter((i) => i.kind === "AVATAR").map((i) => i.id), userId, "AVATAR");
  await deleteImages(flyers.filter((id) => !usedIds.has(id)), userId, "FLYER");
}
