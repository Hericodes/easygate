import Link from "next/link";
import { LockIcon, TicketIcon } from "./icons";
import { naira, ticketsLeft } from "@/lib/format";
import { ticketFee } from "@/lib/pricing";

type Option = { id: string; name: string; priceKobo: number; quantity: number; sold: number; held: number };

/** The ticket types for an event, each with price, availability and a Select button into checkout. */
export default function TicketOptions({
  slug,
  ticketTypes,
  loggedIn,
  maxPerUser,
  promo,
}: {
  slug: string;
  ticketTypes: Option[];
  loggedIn: boolean;
  maxPerUser?: number;
  /** A promo code from the event link, passed on to checkout for paid tickets. */
  promo?: string;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="px-5 pb-3 pt-5">
        <h2 className="text-2xl font-medium">Tickets</h2>
        <p className="text-sm text-muted">
          Choose a ticket type to continue.{maxPerUser && maxPerUser < 10 ? ` Up to ${maxPerUser} per person.` : ""}
        </p>
      </div>

      <ul className="space-y-2.5 px-3 pb-3">
        {ticketTypes.map((t) => {
          const left = ticketsLeft(t);
          const soldOut = left === 0;
          const checkout = `/events/${slug}/checkout?type=${t.id}${promo && t.priceKobo > 0 ? `&promo=${encodeURIComponent(promo)}` : ""}`;
          const href = loggedIn ? checkout : `/login?next=${encodeURIComponent(checkout)}`;
          return (
            <li key={t.id}>
              <div
                className={`flex items-center gap-3 rounded-xl border p-3.5 transition ${
                  soldOut ? "border-line bg-sand/50 opacity-60" : "border-line bg-white hover:border-[#cfc1ab]"
                }`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-sand text-ink">
                  <TicketIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{t.name}</p>
                  <p className={`text-xs font-medium ${!soldOut && left <= 20 ? "text-hot" : "text-muted"}`}>
                    {soldOut ? "Sold out" : left <= 20 ? `Only ${left} left` : `${left.toLocaleString()} available`}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <div className="text-right">
                    <p className="font-display text-lg font-semibold text-ink">{naira(t.priceKobo)}</p>
                    {t.priceKobo > 0 && <p className="text-[11px] text-muted">+ {naira(ticketFee(t.priceKobo))} fee</p>}
                  </div>
                  {!soldOut && (
                    <Link href={href} className="btn-primary h-8 rounded-lg px-4 text-xs">
                      Select
                    </Link>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="flex items-center justify-center gap-1.5 border-t border-line px-5 py-3.5 text-center text-xs text-muted">
        <LockIcon className="h-3.5 w-3.5 shrink-0" /> Secure checkout · QR ticket instantly
      </p>
    </div>
  );
}
