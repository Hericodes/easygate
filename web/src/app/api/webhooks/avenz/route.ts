import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { AvenzConfigError, parseAvenzConfig, parseAvenzWebhook, verifyAvenzSignature } from "@/lib/avenz";
import { syncPayment } from "@/lib/payments";
import { markRefundFailed } from "@/lib/tickets";

/**
 * Notifications from the Avenz Lab payment hub (register {APP_URL}/api/webhooks/avenz as the product's webhook URL).
 * Each is only a signed trigger: after checking the signature, Look4Event asks the hub for the payment and acts on that.
 * - payment.succeeded / payment.failed / payment.refunded: brought in line with the hub's record
 * - payment.refund_failed: our refund request failed, so it shows as "Retry refund" and the daily job tries again
 * Answer 2xx once handled (or for events we don't use); anything else makes the hub retry later.
 */
export async function POST(req: Request) {
  let config;
  try {
    config = parseAvenzConfig();
  } catch (err) {
    if (err instanceof AvenzConfigError) {
      console.error("Avenz webhook: hub not configured", err.message);
      return NextResponse.json({ error: "Not configured" }, { status: 503 });
    }
    throw err;
  }
  const raw = await req.text();
  if (!verifyAvenzSignature(raw, req.headers.get("x-avenz-signature"), config.webhookSecret)) {
    console.warn(JSON.stringify({ event: "avenz_webhook_signature_rejected" }));
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  const event = parseAvenzWebhook(raw);
  if (!event) return NextResponse.json({ error: "Unreadable notification" }, { status: 400 });
  if (event.productId !== config.productId) return NextResponse.json({ ignored: "another product" });

  try {
    if (event.event === "payment.refund_failed") {
      await markRefundFailed(event.productRef, event.refundKey);
    } else if (["payment.succeeded", "payment.failed", "payment.refunded"].includes(event.event)) {
      await syncPayment(event.productRef);
    } else {
      return NextResponse.json({ ignored: event.event });
    }
  } catch (err) {
    // 500 so the hub retries later.
    console.error("Avenz webhook failed", event.event, event.productRef, err instanceof Error ? `${err.name}: ${err.message}` : err);
    Sentry.captureException(err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
