import { createHash, randomInt, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { layout, sendEmail } from "./email";
import { later } from "./later";
import { enforce } from "./rate-limit";

/**
 * The organizer's 4-digit withdrawal PIN. It's asked for on every withdrawal and every bank account change, so
 * someone who gets into a logged-in phone or browser still can't move the money.
 */

export const PIN_MAX_TRIES = 5;
export const PIN_LOCK_MINUTES = 60;
export const RESET_MINUTES = 10;
export const RESET_MAX_TRIES = 5;

const LOCKED = `Too many wrong PINs. Try again in an hour, or tap "Forgot PIN" to reset it with a code sent to your email.`;
const NO_PIN = "Create your withdrawal PIN first.";
const WRONG_CODE = "That code isn't right, or it has expired. Check the latest email from us, or ask for a new code.";

/** 4 digits, and not one of the first ones anybody would guess (1111, 1234, 4321). */
export function checkNewPin(pin: string) {
  if (!/^\d{4}$/.test(pin)) throw new UserError("Your PIN must be 4 digits");
  const steps = [1, 2, 3].map((i) => Number(pin[i]) - Number(pin[i - 1]));
  if (steps.every((s) => s === steps[0]) && Math.abs(steps[0]) <= 1) {
    throw new UserError("That PIN is too easy to guess. Choose another one.");
  }
}

/** What the screens need: whether there's a PIN, and whether creating one asks for the account password. */
export async function pinStatus(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true, withdrawalPin: { select: { userId: true } } },
  });
  return { set: Boolean(user.withdrawalPin), needsPassword: Boolean(user.passwordHash) };
}

/**
 * Creates the first PIN. Accounts with a password must type it (being logged in isn't enough); Google accounts
 * don't have one. Either way the organizer is emailed.
 */
export async function createPin(userId: string, pin: string, password?: string) {
  checkNewPin(pin);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, passwordHash: true, withdrawalPin: { select: { userId: true } } },
  });
  if (user.withdrawalPin) throw new UserError("You already have a PIN. Type it to change it, or reset it if you forgot it.", 409);
  if (user.passwordHash) {
    if (!password) throw new UserError("Type your Look4Event password to create a PIN");
    await enforce(`pin-password:${userId}`, 5, 900, "Too many tries. Try again in 15 minutes.");
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new UserError("That password is wrong");
  }
  try {
    await prisma.withdrawalPin.create({ data: { userId, email: user.email, pinHash: await bcrypt.hash(pin, 10) } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new UserError("You already have a PIN.", 409);
    throw err;
  }
  await pinChanged(userId, user.email, "created");
}

/** Throws unless `pin` is right. Five wrong ones in a row lock it for an hour and email the organizer. */
export async function verifyPin(userId: string, pin: string | undefined) {
  const row = await prisma.withdrawalPin.findUnique({ where: { userId }, include: { user: { select: { email: true, emailVerifiedAt: true } } } });
  if (!row) throw new UserError(NO_PIN, 409);
  if (!pin || !/^\d{4}$/.test(pin)) throw new UserError("Type your 4-digit withdrawal PIN");

  const now = new Date();
  if (row.lockedUntil) {
    if (row.lockedUntil > now) throw new UserError(LOCKED, 429);
    // The lock has run out: start counting again (once, however many requests arrive together).
    await prisma.withdrawalPin.updateMany({ where: { userId, lockedUntil: row.lockedUntil }, data: { failedTries: 0, lockedUntil: null } });
  }
  // The try is counted before the PIN is checked, so sending many guesses at once can't get past the limit.
  const counted = await prisma.withdrawalPin.updateMany({
    where: { userId, pinHash: row.pinHash, lockedUntil: null, failedTries: { lt: PIN_MAX_TRIES } },
    data: { failedTries: { increment: 1 } },
  });
  if (counted.count === 0) {
    await lockIfUsedUp(userId, row.email);
    throw new UserError(LOCKED, 429);
  }
  if (await bcrypt.compare(pin, row.pinHash)) {
    await prisma.withdrawalPin.updateMany({
      where: { userId, pinHash: row.pinHash },
      // The PIN proves it's the owner, so a changed account email is trusted for resets from now on, once it's confirmed.
      data: { failedTries: 0, lockedUntil: null, ...(row.user.emailVerifiedAt ? { email: row.user.email } : {}) },
    });
    return;
  }
  if (await lockIfUsedUp(userId, row.email)) throw new UserError(LOCKED, 429);
  const { failedTries } = await prisma.withdrawalPin.findUniqueOrThrow({ where: { userId }, select: { failedTries: true } });
  const left = Math.max(0, PIN_MAX_TRIES - failedTries);
  throw new UserError(`Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left.`);
}

async function lockIfUsedUp(userId: string, email: string) {
  const locked = await prisma.withdrawalPin.updateMany({
    where: { userId, failedTries: { gte: PIN_MAX_TRIES }, lockedUntil: null },
    data: { lockedUntil: new Date(Date.now() + PIN_LOCK_MINUTES * 60e3) },
  });
  if (locked.count === 0) return false;
  await audit({ actorId: userId, action: "PIN_LOCKED", targetType: "USER", targetId: userId, summary: "Withdrawal PIN locked after too many wrong tries" });
  later(async () => {
    const { html, text } = layout({
      heading: "Your withdrawal PIN is locked",
      paragraphs: [
        `Someone typed the wrong withdrawal PIN ${PIN_MAX_TRIES} times, so withdrawals and bank account changes are blocked for an hour. Your money hasn't moved.`,
        "If it was you, wait an hour or reset the PIN from your earnings page. If it wasn't you, change your password now and contact Look4Event support.",
      ],
      button: { label: "Open your earnings", href: "/organizer/payouts#withdrawal-pin" },
    });
    await sendEmail({ to: email, subject: "Your withdrawal PIN is locked", html, text });
  });
  return true;
}

export async function changePin(userId: string, currentPin: string, pin: string) {
  checkNewPin(pin);
  await verifyPin(userId, currentPin);
  await savePin(userId, pin, "changed");
}

const hashCode = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest("hex");

/**
 * Emails a 6-digit code that lets the organizer choose a new PIN. It goes to the address the account had when the
 * PIN was last used, not simply the current one: otherwise someone in a logged-in account could change the email
 * and send the code to themselves. Returns where it went, partly hidden.
 */
export async function sendPinResetCode(userId: string) {
  const row = await prisma.withdrawalPin.findUnique({ where: { userId } });
  if (!row) throw new UserError(NO_PIN, 409);
  await enforce(`pin-reset:${userId}`, 3, 900, "We've sent a few codes already. Wait 15 minutes before asking for another.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.withdrawalPin.update({
    where: { userId },
    data: { resetCodeHash: hashCode(userId, code), resetExpiresAt: new Date(Date.now() + RESET_MINUTES * 60e3), resetTries: 0 },
  });
  const { html, text } = layout({
    heading: `Your code: ${code}`,
    paragraphs: [
      "Type this code on Look4Event to choose a new withdrawal PIN.",
      `It works once, for the next ${RESET_MINUTES} minutes. Don't share it with anyone. Look4Event will never ask you for it.`,
    ],
    footer: "Didn't ask for this? Someone may be logged in to your account: change your password now. Your PIN stays the same.",
  });
  if (!(await sendEmail({ to: row.email, subject: `${code} is your code to reset your withdrawal PIN`, html, text }))) {
    throw new UserError("We couldn't send the email just now. Try again in a minute.", 502);
  }
  return maskEmail(row.email);
}

export const maskEmail = (email: string) => email.replace(/^(.{1,2})[^@]*/, "$1•••");

/** Chooses a new PIN with the emailed code. Also lifts a lock. */
export async function resetPin(userId: string, code: string, pin: string) {
  checkNewPin(pin);
  const row = await prisma.withdrawalPin.findUnique({ where: { userId } });
  if (!row) throw new UserError(NO_PIN, 409);
  if (!row.resetCodeHash) throw new UserError(WRONG_CODE);
  // Counted before checking, like the PIN itself.
  const counted = await prisma.withdrawalPin.updateMany({
    where: { userId, resetCodeHash: row.resetCodeHash, resetExpiresAt: { gt: new Date() }, resetTries: { lt: RESET_MAX_TRIES } },
    data: { resetTries: { increment: 1 } },
  });
  if (counted.count === 0) throw new UserError(WRONG_CODE);
  if (!timingSafeEqual(Buffer.from(row.resetCodeHash), Buffer.from(hashCode(userId, code.replace(/\D/g, ""))))) throw new UserError(WRONG_CODE);
  await savePin(userId, pin, "reset", row.resetCodeHash);
}

/** Stores a new PIN and clears tries, lock and reset code. With `usingCode`, only if that code is still unused. */
async function savePin(userId: string, pin: string, how: "changed" | "reset", usingCode?: string) {
  const saved = await prisma.withdrawalPin.updateMany({
    where: { userId, ...(usingCode ? { resetCodeHash: usingCode } : {}) },
    data: { pinHash: await bcrypt.hash(pin, 10), failedTries: 0, lockedUntil: null, resetCodeHash: null, resetExpiresAt: null, resetTries: 0 },
  });
  if (saved.count === 0) throw new UserError(WRONG_CODE);
  const { email } = await prisma.withdrawalPin.findUniqueOrThrow({ where: { userId }, select: { email: true } });
  await pinChanged(userId, email, how);
}

async function pinChanged(userId: string, email: string, how: "created" | "changed" | "reset") {
  await audit({ actorId: userId, action: "PIN_SAVED", targetType: "USER", targetId: userId, summary: `Withdrawal PIN ${how}` });
  later(async () => {
    const { html, text } = layout({
      heading: `Your withdrawal PIN was ${how}`,
      paragraphs: [
        "You'll need it for every withdrawal and every change to your bank account. Don't share it with anyone.",
        "If this wasn't you, change your password now and contact Look4Event support straight away.",
      ],
      button: { label: "Open your earnings", href: "/organizer/payouts" },
    });
    await sendEmail({ to: email, subject: `Your withdrawal PIN was ${how}`, html, text });
  });
}
