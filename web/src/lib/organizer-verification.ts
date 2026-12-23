import { prisma } from "./db";
import { UserError } from "./api";
import { audit } from "./audit";
import { isOrganizer, isVerifiedOrganizer } from "./auth";
import { later } from "./later";
import { sendOrganizerVerified } from "./notify";

/**
 * Open hosting: anyone can host, and an admin verifies organizers. Verifying means checking who they are: call or
 * WhatsApp the phone number they gave, and check that the payout bank account is in their name (or their club's).
 * It's required before an organizer is paid anything, and their events then go live without review.
 */

/** What an admin checks before verifying, shown next to the button. */
export const VERIFY_CHECKLIST =
  "Call or WhatsApp them on the number they gave, and check that the bank account name matches them or their club.";

export async function setOrganizerVerified(userId: string, verified: boolean, admin: { id: string }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, role: true, organizerVerifiedAt: true } });
  if (!user) throw new UserError("Account not found", 404);
  if (!isOrganizer(user)) throw new UserError("Only organizers can be verified");
  if (Boolean(user.organizerVerifiedAt) === verified) return false;
  await prisma.user.update({ where: { id: userId }, data: { organizerVerifiedAt: verified ? new Date() : null, verificationRequestedAt: null } });
  await audit({
    actorId: admin.id,
    action: verified ? "ORGANIZER_VERIFIED" : "ORGANIZER_UNVERIFIED",
    targetType: "USER",
    targetId: userId,
    summary: `${verified ? "Verified" : "Removed verification from"} organizer ${user.name}`,
  });
  if (verified) later(() => sendOrganizerVerified(userId));
  return true;
}

/**
 * "Get verified": an organizer asks to be checked before their first payout, so it doesn't hold the money up.
 * Needs their bank account, since admins check its name. Asking again changes nothing.
 */
export async function requestVerification(user: { id: string; name: string }) {
  const me = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, organizerVerifiedAt: true, verificationRequestedAt: true, payoutAccount: { select: { id: true } } },
  });
  if (!me || !isOrganizer(me)) throw new UserError("Start hosting first", 403);
  if (isVerifiedOrganizer(me)) throw new UserError("You're already verified");
  if (!me.payoutAccount) throw new UserError("Add the bank account you want to be paid into first: we check its name when we verify you");
  if (me.verificationRequestedAt) return me.verificationRequestedAt;
  const at = new Date();
  await prisma.user.update({ where: { id: user.id }, data: { verificationRequestedAt: at } });
  await audit({ actorId: user.id, action: "VERIFICATION_REQUESTED", targetType: "USER", targetId: user.id, summary: `${user.name} asked to be verified` });
  return at;
}

/** Throws unless the organizer has been verified: nobody is paid out before an admin has checked who they are. */
export async function assertVerifiedForPayout(organizerId: string) {
  const user = await prisma.user.findUnique({ where: { id: organizerId }, select: { role: true, organizerVerifiedAt: true } });
  if (!isVerifiedOrganizer(user)) {
    throw new UserError(`Verify this organizer before paying them. ${VERIFY_CHECKLIST}`, 409);
  }
}
