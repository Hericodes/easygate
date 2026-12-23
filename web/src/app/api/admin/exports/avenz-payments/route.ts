import { getCurrentUser, isSuperAdmin } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { paymentExportRows, toCsv } from "@/lib/payment-export";

export const dynamic = "force-dynamic";

/**
 * Super admins only: every paid-for order and free-event fee as a CSV file, for Avenz Lab to import into its payment
 * hub (Admin → Products → Look4Event → Import old payments). It holds buyers' names and emails, so each download is
 * recorded in the audit log.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError("Log in first", 401);
  if (!isSuperAdmin(user)) return jsonError("Super admins only", 403);

  const rows = await paymentExportRows();
  await audit({
    actorId: user.id,
    action: "PAYMENTS_EXPORTED",
    targetType: "ORDER",
    targetId: "avenz-export",
    summary: `${user.name} downloaded ${rows.length} payment${rows.length === 1 ? "" : "s"} for Avenz Lab`,
  });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="look4event-payments-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
