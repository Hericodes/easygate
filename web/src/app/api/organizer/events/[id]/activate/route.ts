import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { startActivation } from "@/lib/activation";
import { initializeTransaction, paystackEnabled } from "@/lib/paystack";
import { enforce } from "@/lib/rate-limit";

/** Starts the N500 payment that sends a free event to review. Returns { redirectUrl } (Paystack, or the dev mock). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { id } = await params;
    await enforce(`activate:${user.id}`, 10, 600, "Too many payment attempts. Wait a few minutes and try again.");
    const event = await loadManagedEvent(id, user);
    const activation = await startActivation(event, user.id);

    if (paystackEnabled()) {
      const appUrl = process.env.APP_URL ?? new URL(req.url).origin;
      const tx = await initializeTransaction({
        email: user.email,
        amountKobo: activation.amountKobo,
        reference: activation.reference,
        callbackUrl: `${appUrl}/api/payments/verify`,
        metadata: { kind: "free_event_fee", eventId: event.id, event: event.title },
      });
      return NextResponse.json({ redirectUrl: tx.authorization_url, reference: activation.reference });
    }
    if (process.env.NODE_ENV === "production") return jsonError("Payments are not configured", 503);
    return NextResponse.json({ redirectUrl: `/checkout/mock?reference=${activation.reference}`, reference: activation.reference });
  } catch (err) {
    return handleError(err);
  }
}
