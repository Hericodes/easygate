import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { isValidWebhookSignature } from "@/lib/paystack";
import { confirmPayment } from "@/lib/payments";
import { markRefundFailed, markRefunded } from "@/lib/tickets";

/**
 * Paystack webhook. Set the URL in the Paystack dashboard to {APP_URL}/api/payments/webhook.
 * - charge.success: catches payments where the buyer closed the tab before being redirected back.
 * - refund.processed / refund.failed: keeps refunded orders up to date.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!isValidWebhookSignature(raw, req.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  const event = JSON.parse(raw);
  try {
    if (event.event === "charge.success") {
      await confirmPayment(event.data.reference, event.data.amount);
    } else if (event.event === "refund.processed" || event.event === "refund.failed") {
      const reference: string | undefined = event.data?.transaction_reference ?? event.data?.transaction?.reference;
      if (reference) {
        if (event.event === "refund.processed") await markRefunded(reference);
        else await markRefundFailed(reference);
      }
    }
  } catch (err) {
    // Answer 500 so Paystack retries later.
    console.error("Webhook failed", event.event, err);
    Sentry.captureException(err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
