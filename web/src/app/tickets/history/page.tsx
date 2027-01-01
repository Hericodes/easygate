import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTransactions, type Transaction } from "@/lib/transactions";
import { money, naira } from "@/lib/format";
import { canAskForRefund } from "@/lib/refund-requests";
import RefundAskButton from "@/components/RefundAskButton";
import TicketTabs from "@/components/TicketTabs";
import StatTile from "@/components/StatTile";
import EmptyState from "@/components/EmptyState";
import {
  AlertIcon,
  BanIcon,
  BanknoteIcon,
  ClockIcon,
  CreditCardIcon,
  ReceiptIcon,
  RefreshIcon,
  SendIcon,
  TicketIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";

const KIND: Record<Transaction["kind"], { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  payment: { icon: CreditCardIcon, cls: "bg-brand-50 text-brand-700" },
  free: { icon: TicketIcon, cls: "bg-brand-50 text-brand-700" },
  not_completed: { icon: AlertIcon, cls: "bg-sand text-muted" },
  refund_asked: { icon: SendIcon, cls: "bg-amber-50 text-amber-700" },
  refund_declined: { icon: BanIcon, cls: "bg-red-50 text-red-700" },
  refund_started: { icon: ClockIcon, cls: "bg-amber-50 text-amber-700" },
  refunded: { icon: RefreshIcon, cls: "bg-emerald-50 text-emerald-700" },
  sent: { icon: SendIcon, cls: "bg-sand text-ink" },
  received: { icon: TicketIcon, cls: "bg-emerald-50 text-emerald-700" },
};

const ORDER_CHIP: Record<string, { label: string; cls: string }> = {
  PAID: { label: "Paid", cls: "bg-emerald-50 text-emerald-700" },
  REFUND_PENDING: { label: "Refund on its way", cls: "bg-amber-50 text-amber-800" },
  REFUNDED: { label: "Refunded", cls: "bg-sky-50 text-sky-700" },
};

const lagosTime = (d: Date) =>
  d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const lagosMonth = (d: Date) => d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", month: "long", year: "numeric" });

/** Every payment, refund and ticket movement on the account, newest first. */
export default async function TransactionsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/tickets/history");
  const { transactions, orders, summary } = await getTransactions(user.id);
  const orderById = new Map(orders.map((o) => [o.id, o]));

  // Group by month for scanning.
  const months: [string, Transaction[]][] = [];
  for (const t of transactions) {
    const m = lagosMonth(t.at);
    const last = months[months.length - 1];
    if (last && last[0] === m) last[1].push(t);
    else months.push([m, [t]]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Transactions</h1>
          <p className="mt-1 text-sm text-muted">Every payment, refund and ticket you sent or received.</p>
        </div>
        <TicketTabs active="history" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatTile label="Total spent" value={naira(summary.totalSpentKobo).replace("Free", "₦0")} icon={<BanknoteIcon className="h-5 w-5" />} />
        <StatTile label="Refunded to you" value={money(summary.refundedKobo)} icon={<RefreshIcon className="h-5 w-5" />} delay={70} />
        <StatTile
          label="Tickets bought"
          value={summary.ticketsBought.toLocaleString()}
          icon={<TicketIcon className="h-5 w-5" />}
          delay={140}
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {transactions.length === 0 ? (
        <EmptyState icon={<ReceiptIcon className="h-7 w-7" />} title="No transactions yet" text="Your payments, refunds and tickets show up here.">
          <Link href="/events" className="btn-primary">
            Find events
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {months.map(([month, items]) => (
            <section key={month}>
              <h2 className="eyebrow mb-2 px-1">{month}</h2>
              <ul className="card animate-fade-up divide-y divide-line overflow-hidden">
                {items.map((t) => {
                  const k = KIND[t.kind];
                  const Icon = k.icon;
                  const order = t.orderId ? orderById.get(t.orderId) : undefined;
                  const chip = (t.kind === "payment" || t.kind === "free") && order ? ORDER_CHIP[order.status] : undefined;
                  const canAsk = t.kind === "payment" && order && canAskForRefund(order).ok;
                  return (
                    <li key={t.id} className="px-4 py-3.5 sm:px-5">
                      <div className="flex items-start gap-3">
                        <span aria-hidden className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${k.cls}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <p className="font-semibold text-ink">{t.title}</p>
                            <Amount t={t} />
                          </div>
                          <div className="flex items-start justify-between gap-3">
                            {t.event.hidden ? (
                              <span className="truncate text-sm text-ink/80">{t.event.title}</span>
                            ) : (
                              <Link href={`/events/${t.event.slug}`} className="truncate text-sm text-ink/80 hover:text-brand-600">
                                {t.event.title}
                              </Link>
                            )}
                            {chip && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${chip.cls}`}>{chip.label}</span>}
                          </div>
                          <p className="mt-0.5 text-xs text-muted">
                            {t.detail} · {lagosTime(t.at)}
                            {t.reference && (t.kind === "payment" || t.kind === "not_completed" || t.kind === "free") && (
                              <>
                                {" "}
                                · Ref <span className="font-mono">{t.reference}</span>
                              </>
                            )}
                          </p>
                          {t.kind === "not_completed" && order?.status === "PENDING" && (
                            <a
                              href={`/api/payments/verify?reference=${encodeURIComponent(order.reference)}`}
                              className="mt-1 inline-block text-xs font-semibold text-brand-600 hover:underline"
                            >
                              Check payment
                            </a>
                          )}
                          {t.kind === "payment" && order?.status === "PAID" && order.refundAskStatus === "PENDING" && (
                            <p className="mt-1 text-xs font-semibold text-amber-700">Refund requested · we&apos;ll email you</p>
                          )}
                          {canAsk && order && (
                            <div className="mt-2 rounded-xl bg-amber-50/70 p-3 text-sm">
                              <p className="mb-2 text-amber-900">The organizer changed this event&apos;s date, time or venue. Can&apos;t make it anymore?</p>
                              <RefundAskButton reference={order.reference} amountKobo={order.amountKobo} compact />
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <p className="text-sm text-muted">
        Charged but don&apos;t see your ticket?{" "}
        <Link href="/help" className="font-semibold text-brand-600 hover:underline">
          Contact Look4Event support
        </Link>{" "}
        with your payment reference. See the{" "}
        <Link href="/refunds" className="font-semibold text-brand-600 hover:underline">
          refund policy
        </Link>{" "}
        for when tickets can be refunded.
      </p>
    </div>
  );
}

/** −₦4,280 for money out, +₦4,280 for money back, the amount greyed when nothing moved. */
function Amount({ t }: { t: Transaction }) {
  if (t.direction === "out") return <p className="shrink-0 font-semibold tabular-nums text-ink">−{money(t.amountKobo)}</p>;
  if (t.direction === "in") return <p className="shrink-0 font-semibold tabular-nums text-emerald-700">+{money(t.amountKobo)}</p>;
  if (t.kind === "free") return <p className="shrink-0 text-sm font-semibold text-muted">Free</p>;
  if (t.amountKobo > 0 && (t.kind === "not_completed" || t.kind === "refund_started" || t.kind === "refund_asked")) {
    return <p className="shrink-0 text-sm tabular-nums text-muted">{money(t.amountKobo)}</p>;
  }
  return null;
}
