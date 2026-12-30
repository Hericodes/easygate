import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { z } from "zod";
import { feeDescription, startActivation } from "@/lib/activation";
import { avenzEnabled, createAvenzPayment } from "@/lib/avenz";
import { siteUrl } from "@/lib/site";
import { enforce } from "@/lib/rate-limit";

const body = z.object({
  // An edit that needs a bigger fee than was paid (FeeTopUpError): what the event will become.
  topUp: z.object({ access: z.enum(["PUBLIC", "CODE", "PRIVATE"]), guests: z.number().int().min(1).max(1_000_000) }).optional(),
});

/**
 * Starts the hosting-fee payment that sends a free event to review, or (with `topUp`) the difference an edit needs.
 * Returns { redirectUrl } (the hub's checkout, or the dev mock).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { id } = await params;
    await enforce(`activate:${user.id}`, 10, 600, "Too many payment attempts. Wait a few minutes and try again.");
    const event = await loadManagedEvent(id, user);
    const { topUp } = body.parse(await req.json().catch(() => ({})));
    const activation = await startActivation(event, user.id, topUp);

    if (avenzEnabled()) {
      try {
        const payment = await createAvenzPayment({
          reference: activation.reference,
          amountKobo: activation.amountKobo,
          description: feeDescription(event, topUp),
          details: [{ label: "Event", value: event.title }],
          customer: { name: user.name, email: user.email },
          returnUrl: `${siteUrl()}/api/payments/verify`,
          metadata: { kind: "free_event_fee", eventId: event.id, event: event.title },
        });
        return NextResponse.json({ redirectUrl: payment.checkout_url, reference: activation.reference });
      } catch (err) {
        console.error("FEE PAYMENT START FAILED", err instanceof Error ? `${err.name}: ${err.message}` : err);
        return jsonError("We couldn't start the payment. Nothing was charged; please try again.", 502);
      }
    }
    if (process.env.NODE_ENV === "production") return jsonError("Payments are not configured", 503);
    return NextResponse.json({ redirectUrl: `/checkout/mock?reference=${activation.reference}`, reference: activation.reference });
  } catch (err) {
    return handleError(err);
  }
}
