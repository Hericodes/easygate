import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError } from "@/lib/api";
import { clientIp, enforce } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/guests";
import { sendGuestLinks } from "@/lib/guest-emails";
import { later } from "@/lib/later";

const schema = z.object({ email: z.string().trim().max(200).email("Enter a valid email address") });

/** "Lost your guest link?": emails the links again. Always says the same thing, so it can't be used to check who registered. */
export async function POST(req: Request) {
  try {
    const { email } = schema.parse(await req.json());
    await enforce(`guest-resend:${await clientIp()}`, 5, 3600, "Too many requests. Try again in a while.");
    await enforce(`guest-resend:${normalizeEmail(email)}`, 3, 3600, "Too many requests. Try again in a while.");
    later(() => sendGuestLinks(email));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
