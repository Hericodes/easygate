import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { isValidWebhook } from "@/lib/paystack";
import { confirmPayment } from "@/lib/payments";
import { confirmActivation, isActivationReference } from "@/lib/activation";
import { settleWithdrawal } from "@/lib/withdrawals";
import { markRefundFailed, markRefunded } from "@/lib/tickets";

/**
 * Paystack webhook. Set the URL in the Paystack dashboard to {APP_URL}/api/payments/webhook.
 * - charge.success: catches payments where the buyer closed the tab before being redirected back.
 * - refund.processed / refund.failed: keeps refunded orders up to date.
 * - transfer.success / transfer.failed / transfer.reversed: organizer withdrawals.
 */
export async function POST(req: Request) {
  // The signature covers the exact bytes Paystack sent, so check them before parsing.
  const raw = Buffer.from(await req.arrayBuffer());
  if (!isValidWebhook(raw, req.headers)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  const event = JSON.parse(raw.toString("utf8"));
  try {
    if (event.event === "charge.success") {
      const reference: string = event.data.reference;
      if (isActivationReference(reference)) await confirmActivation(reference, event.data.amount);
      else await confirmPayment(reference, event.data.amount);
    } else if (event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") {
      // Organizer withdrawals.
      const reference: string | undefined = event.data?.reference;
      const outcome = event.event === "transfer.success" ? "SUCCESS" : event.event === "transfer.failed" ? "FAILED" : "REVERSED";
      if (reference) await settleWithdrawal(reference, outcome, event.data?.reason ?? event.data?.gateway_response);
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
