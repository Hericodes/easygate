import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { canAskForRefund } from "@/lib/refund-requests";
import { getTransactions } from "@/lib/transactions";

/**
 * Every payment, refund and ticket sent or received by the signed-in user, newest first (used by the mobile app).
 * Lines about an order carry where it stands now, and whether its buyer can ask for a refund.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  const { transactions, orders, summary } = await getTransactions(user.id);
  const byId = new Map(orders.map((o) => [o.id, o]));
  return NextResponse.json(
    {
      transactions: transactions.map(({ orderId, ...t }) => {
        const o = orderId ? byId.get(orderId) : undefined;
        return { ...t, order: o ? { status: o.status, refundAskStatus: o.refundAskStatus, canAskForRefund: canAskForRefund(o).ok } : null };
      }),
      summary,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
