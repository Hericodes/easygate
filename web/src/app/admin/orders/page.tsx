import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { adminOrders } from "@/lib/admin-lists";
import { isSuperAdmin } from "@/lib/auth";
import { eventDate, money } from "@/lib/format";
import AdminSearch from "@/components/AdminSearch";
import EmptyState from "@/components/EmptyState";
import RefundAskActions from "@/components/RefundAskActions";
import RefundButton from "@/components/RefundButton";
import { ReceiptIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const STATUS: Record<string, [string, string]> = {
  PAID: ["bg-emerald-50 text-emerald-700", "Paid"],
  PENDING: ["bg-amber-50 text-amber-700", "Paying now"],
  EXPIRED: ["bg-sand text-muted", "Not completed"],
  FAILED: ["bg-red-50 text-red-700", "Failed"],
  REFUND_PENDING: ["bg-amber-50 text-amber-800", "Refunding"],
  REFUNDED: ["bg-sky-50 text-sky-700", "Refunded"],
};

/** Look up payments, e.g. when a student says "I paid but have no ticket". */
export default async function AdminOrders({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const admin = await requireAdmin("/admin/orders");
  const { tab, q, tabs, orders } = await adminOrders(await searchParams);

  return (
    <div className="space-y-4">
      {isSuperAdmin(admin) && (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">Payments for Avenz Lab</p>
            <p className="text-sm text-muted">
              Every paid order and event fee as a CSV file. Avenz Lab imports it into its payment hub, so payments from
              before the switch can be refunded there too.
            </p>
          </div>
          <a
            href="/api/admin/exports/avenz-payments"
            download
            className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink/90"
          >
            Download CSV
          </a>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {tabs.map(({ value, label, count }) => (
            <Link
              key={value}
              href={`/admin/orders?status=${value}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${
                tab === value ? "bg-ink text-white ring-ink" : "bg-white text-muted ring-line hover:text-ink"
              }`}
            >
              {label}
              {count > 0 && <span className="ml-1.5 rounded-full bg-hot px-1.5 py-0.5 text-[10px] font-bold text-white">{count}</span>}
            </Link>
          ))}
        </div>
        <AdminSearch action="/admin/orders" q={q} placeholder="Reference, email, name or event" hidden={{ status: tab }} />
      </div>

      {orders.length === 0 ? (
        <EmptyState icon={<ReceiptIcon className="h-7 w-7" />} title="No orders found" text="Try another filter or search." />
      ) : (
        <ul className="card animate-fade-up divide-y divide-line overflow-hidden">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-ink">
                  {o.quantity} × {o.ticketType} ·{" "}
                  <Link href={`/events/${o.event.slug}`} className="hover:text-brand-700">
                    {o.event.title}
                  </Link>
                </p>
                <p className="truncate text-sm text-muted">
                  {o.user.name} · {o.user.email}
                </p>
                <p className="text-xs text-muted">
                  <span className="font-mono">{o.reference}</span> · {eventDate(o.createdAt)} · {o.tickets} ticket
                  {o.tickets === 1 ? "" : "s"} issued
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5 text-right">
                <p className="font-bold tabular-nums text-ink">{money(o.amountKobo)}</p>
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${(STATUS[o.status] ?? STATUS.EXPIRED)[0]}`}>
                  {(STATUS[o.status] ?? [null, o.status])[1]}
                  {o.refundStuck ? ": the payment hub didn't accept it yet" : ""}
                </span>
                {o.refundReason && <p className="max-w-[14rem] text-[11px] text-muted">{o.refundReason}</p>}
                {o.ask ? (
                  <>
                    <p className="max-w-[16rem] text-[11px] text-amber-800">
                      <span className="font-semibold">Asked for a refund</span> {o.ask.at ? eventDate(o.ask.at) : ""}: {o.ask.reason}
                      <br />
                      Event starts {eventDate(o.event.startsAt)}
                    </p>
                    <RefundAskActions orderId={o.id} amountKobo={o.amountKobo} />
                  </>
                ) : (
                  o.status === "PAID" && <RefundButton orderId={o.id} checkedIn={o.checkedIn} />
                )}
                {o.refundStuck && <RefundButton orderId={o.id} retry />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
