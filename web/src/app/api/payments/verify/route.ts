import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { syncPayment } from "@/lib/payments";
import { isActivationReference } from "@/lib/activation";
import { notPaidPath, paidPath, refundedError } from "@/lib/guest-orders";

/**
 * The Avenz hub sends the buyer back here after its checkout (?product_ref=…&status=success|pending|failed|cancelled).
 * The status in the link is never trusted: the payment is checked with the hub before anything changes.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const reference = url.searchParams.get("product_ref") ?? url.searchParams.get("reference");
  const back = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  if (!reference) return back("/tickets?error=missing-reference");
  // The buyer left without paying (cancelled, or the checkout failed): free the seats now if the hub agrees.
  const gaveUp = ["cancelled", "failed"].includes(url.searchParams.get("status") ?? "");

  try {
    if (isActivationReference(reference)) {
      // The N500 free-event fee: back to the event's dashboard page.
      const activation = await prisma.eventActivation.findUnique({ where: { reference } });
      if (!activation) return back("/organizer?error=payment-not-found");
      const page = `/organizer/events/${activation.eventId}`;
      if (activation.status === "PAID") return back(`${page}?fee=paid`);
      const outcome = await syncPayment(reference, { gaveUp });
      if (outcome.kind === "paid") return back(`${page}?fee=${outcome.result.ok ? "paid" : "failed"}`);
      // Still being confirmed: the page updates once the hub's webhook arrives.
      if (outcome.kind === "pending" && !gaveUp) return back(page);
      return back(`${page}?fee=failed`);
    }

    const order = await prisma.order.findUnique({ where: { reference } });
    if (!order) return back("/tickets?error=order-not-found");
    if (order.status === "PAID") return back(await paidPath(reference));

    const outcome = await syncPayment(reference, { gaveUp });
    if (outcome.kind === "paid") {
      const r = outcome.result;
      if (r.ok) return back(await paidPath(reference));
      return back(`/tickets?error=${refundedError("reason" in r ? r.reason : "")}`);
    }
    // Still being confirmed (e.g. a bank transfer): the ticket appears as soon as the hub's webhook arrives.
    if (outcome.kind === "pending" && !gaveUp) return back("/tickets?error=verify-failed");
    return back(await notPaidPath(reference));
  } catch (err) {
    console.error("PAYMENT RETURN CHECK FAILED", reference, err instanceof Error ? `${err.name}: ${err.message}` : err);
    return back("/tickets?error=verify-failed");
  }
}
