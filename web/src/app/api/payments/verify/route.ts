import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { releaseOrder } from "@/lib/tickets";
import { confirmPayment } from "@/lib/payments";
import { verifyTransaction } from "@/lib/paystack";

/** Paystack redirects the buyer here after checkout (?reference=...). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const reference = url.searchParams.get("reference") ?? url.searchParams.get("trxref");
  const back = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  if (!reference) return back("/tickets?error=missing-reference");

  try {
    const order = await prisma.order.findUnique({ where: { reference } });
    if (!order) return back("/tickets?error=order-not-found");
    if (order.status === "PAID") return back(`/tickets?ref=${reference}`);

    const tx = await verifyTransaction(reference);
    if (tx.status !== "success") {
      // Not paid (failed or abandoned): free the held seats. If Paystack later reports a success,
      // the webhook still issues the tickets (or refunds if the seats are gone).
      await releaseOrder(reference);
      return back("/tickets?error=payment-failed");
    }
    const result = await confirmPayment(reference, tx.amount);
    if (result.ok) return back(`/tickets?ref=${reference}`);
    return back(`/tickets?error=${result.reason === "cancelled" ? "event-cancelled" : "sold-out"}`);
  } catch (err) {
    console.error(err);
    return back("/tickets?error=verify-failed");
  }
}
