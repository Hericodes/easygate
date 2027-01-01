import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, UserError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { guestPagePath } from "@/lib/guest-tokens";
import { clientIp, enforce } from "@/lib/rate-limit";
import { registerWithCode, registerWithInvite } from "@/lib/guests";
import { sendGuestConfirmation } from "@/lib/guest-emails";
import { later } from "@/lib/later";
import { startCheckout } from "@/lib/checkout";
import { guestTicketType, startGuestPurchase } from "@/lib/guest-orders";

const schema = z
  .object({
    // An invite link's token (private events), or the event's slug and an access code (code-only events).
    invite: z.string().max(100).optional(),
    slug: z.string().max(200).optional(),
    code: z.string().max(40).optional(),
    ticketTypeId: z.string().max(40).optional().nullable(),
    // Left out when logged in: the account's name and email are used.
    name: z.string().trim().min(2, "Enter your full name").max(100, "That name is too long").optional(),
    email: z.string().trim().max(200).email("Enter a valid email address").optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine((v) => v === "" || /^\+?[0-9 ()-]{7,}$/.test(v), "Enter a valid phone number, or leave it empty")
      .optional()
      .nullable(),
  })
  .refine((d) => Boolean(d.invite) !== Boolean(d.slug), "Open your invite link again");

/**
 * Registers a guest for a private or code-only event, without an account (paid places need one).
 * { payUrl, reference } when the place costs money: the browser goes there to pay.
 * { guestPath } on success: the browser goes straight to the guest page.
 * { checkEmail: true } when the email is already registered: the guest link is emailed again, never shown.
 */
export async function POST(req: Request) {
  try {
    const ip = await clientIp();
    await enforce(`register:${ip}`, 20, 600, "Too many registrations from here. Wait a few minutes and try again.");
    const data = schema.parse(await req.json());
    const user = await getCurrentUser();

    // A paid place: hold it and send them to pay. The registration is made once the payment is confirmed.
    const ticketType = await guestTicketType(data, data.ticketTypeId);
    if (ticketType && ticketType.priceKobo > 0) {
      if (!user) throw new UserError("Log in to pay for your place.", 401);
      await enforce(`order:${user.id}`, 20, 600, "Too many orders in a short time. Wait a few minutes and try again.");
      const purchase = await startGuestPurchase({ ...data, user, visitor: ip });
      if (purchase.kind === "already") return NextResponse.json({ guestPath: purchase.guestPath, already: true });
      return NextResponse.json({ payUrl: await startCheckout({ ...purchase, user }), reference: purchase.order.reference });
    }

    if (!user && (!data.name || !data.email)) throw new UserError(!data.name ? "Enter your full name" : "Enter a valid email address", 422);
    const input = {
      ...data,
      name: user ? user.name : data.name!,
      email: user ? user.email : data.email!,
      visitor: ip,
      account: user ? { userId: user.id, verified: Boolean(user.emailVerifiedAt) } : null,
    };
    const result = data.invite ? await registerWithInvite(data.invite, input) : await registerWithCode(data.slug!, input);
    if (result.kind === "already") {
      const id = result.registrationId;
      // Logged in with this verified email: it's their registration, so take them straight to it.
      if (id && user?.emailVerifiedAt) return NextResponse.json({ guestPath: guestPagePath(id), already: true });
      if (id) later(() => sendGuestConfirmation(id));
      return NextResponse.json({ checkEmail: true, email: input.email });
    }
    later(() => sendGuestConfirmation(result.registrationId));
    return NextResponse.json({ guestPath: result.guestPath });
  } catch (err) {
    return handleError(err);
  }
}
