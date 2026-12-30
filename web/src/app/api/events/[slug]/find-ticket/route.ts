import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleError, UserError } from "@/lib/api";
import { clientIp, enforce } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/guests";
import { sendLookupCode, verifyLookupCode } from "@/lib/find-ticket";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), email: z.string().trim().max(200).email("Enter a valid email address") }),
  z.object({
    action: z.literal("verify"),
    email: z.string().trim().max(200).email("Enter a valid email address"),
    code: z.string().trim().max(20),
  }),
]);

/**
 * "Find my ticket" on an event page (public and code-only events).
 * `send`: emails a one-time code if this email has anything for the event, or a "no ticket found" note if not.
 *   The answer on screen is the same either way.
 * `verify`: with the right code, returns the tickets (with QR codes) or the guest page link.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, title: true, published: true, status: true, access: true },
    });
    if (!event || !event.published || event.status !== "APPROVED" || event.access === "PRIVATE") {
      throw new UserError("This event is not available", 404);
    }
    const input = body.parse(await req.json());
    const ip = await clientIp();
    const email = normalizeEmail(input.email);

    if (input.action === "send") {
      await enforce(`find-ticket-send:${ip}`, 10, 3600, "Too many requests. Try again in a while.");
      await enforce(`find-ticket-send:${event.id}:${email}`, 3, 15 * 60, "We've sent a few codes already. Check your email, or try again in 15 minutes.");
      // One email either way (a code, or "no ticket found"), so the answer here never hints at who's going.
      if (!(await sendLookupCode({ ...event, slug }, email))) {
        throw new UserError("We couldn't send the email just now. Try again in a minute.", 502);
      }
      return NextResponse.json({ sent: true });
    }

    await enforce(`find-ticket-verify:${ip}`, 20, 15 * 60, "Too many tries. Wait a few minutes, then try again.");
    const found = await verifyLookupCode(event, email, input.code);
    return NextResponse.json(found, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}
