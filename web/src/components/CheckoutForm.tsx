"use client";

import { useEffect, useState } from "react";
import { CheckIcon, ClockIcon, LockIcon, MinusIcon, PlusIcon, QrIcon, SmartphoneIcon, TicketIcon } from "./icons";
import { money, naira } from "@/lib/format";
import { SERVICE_FEE_PERCENT, ticketFee } from "@/lib/pricing";

type TT = { id: string; name: string; priceKobo: number; left: number };
type Quote = { code: string; label: string; subtotalKobo: number; discountKobo: number; feeKobo: number; amountKobo: number };

/** Ticket type, quantity and price breakdown, then hands off to the existing order + payment hub flow. */
export default function CheckoutForm({
  ticketTypes,
  initialTypeId,
  initialQty,
  email,
  allowance = 10,
  initialPromo = "",
}: {
  ticketTypes: TT[];
  initialTypeId: string;
  initialQty: number;
  email: string;
  /** How many more tickets this person may get for the event. */
  allowance?: number;
  /** A promo code from the link (?promo=), applied straight away. */
  initialPromo?: string;
}) {
  const [typeId, setTypeId] = useState(initialTypeId);
  const [qty, setQty] = useState(initialQty);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [promoOpen, setPromoOpen] = useState(Boolean(initialPromo));
  const [promoInput, setPromoInput] = useState(initialPromo);
  const [promoCode, setPromoCode] = useState(initialPromo); // the code being applied
  const [quote, setQuote] = useState<Quote | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoTry, setPromoTry] = useState(0); // bumps on Apply, so the same code can be checked again

  const tt = ticketTypes.find((t) => t.id === typeId) ?? ticketTypes[0];
  const maxQty = Math.max(1, Math.min(10, tt.left, allowance));
  // With a promo code the server's quote decides the numbers (the same rules as the order).
  const subtotal = tt.priceKobo * qty;
  const discount = quote?.discountKobo ?? 0;
  const fee = quote?.feeKobo ?? ticketFee(tt.priceKobo) * qty;
  const total = quote?.amountKobo ?? subtotal + fee;
  const free = total === 0;
  const paidTicket = tt.priceKobo > 0;

  // Check the code again whenever the ticket type or quantity changes.
  useEffect(() => {
    if (!promoCode || !paidTicket) {
      setQuote(null);
      return;
    }
    let stale = false;
    setPromoBusy(true);
    setPromoError("");
    fetch("/api/orders/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticketTypeId: tt.id, quantity: qty, promoCode }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (stale) return;
        if (res.ok) return setQuote(body as Quote);
        setQuote(null);
        setPromoError(body.error ?? "That promo code can't be used.");
      })
      .catch(() => !stale && (setQuote(null), setPromoError("Couldn't check the code. Try again.")))
      .finally(() => !stale && setPromoBusy(false));
    return () => {
      stale = true;
    };
  }, [promoCode, promoTry, tt.id, qty, paidTicket]);

  function applyPromo(e: React.FormEvent) {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return setPromoError("Enter a promo code");
    setPromoCode(code);
    setPromoTry((n) => n + 1);
  }

  function removePromo() {
    setPromoCode("");
    setPromoInput("");
    setQuote(null);
    setPromoError("");
  }

  async function pay() {
    setError("");
    setLoading(true);
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticketTypeId: tt.id, quantity: qty, ...(quote ? { promoCode: quote.code } : {}) }),
    });
    const body = await res.json();
    if (!res.ok) {
      setLoading(false);
      return setError(body.error ?? "Something went wrong. Please try again.");
    }
    window.location.href = body.redirectUrl; // the Avenz Lab checkout, or straight to your tickets for free events
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <section className="card p-5 sm:p-6">
          <h2 className="text-lg font-extrabold">Ticket type</h2>
          <div role="radiogroup" aria-label="Ticket type" className="mt-3 space-y-2.5">
            {ticketTypes.map((t) => {
              const soldOut = t.left <= 0;
              const active = t.id === tt.id;
              return (
                <label
                  key={t.id}
                  className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 transition has-focus-visible:ring-2 has-focus-visible:ring-brand-300 ${
                    active ? "border-brand-500 bg-brand-50/60" : "border-line hover:border-brand-200"
                  } ${soldOut ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                >
                  <input
                    type="radio"
                    name="ticketType"
                    className="sr-only"
                    disabled={soldOut}
                    checked={active}
                    onChange={() => {
                      setTypeId(t.id);
                      setQty(1);
                    }}
                  />
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
                      active ? "primary-gradient border-transparent text-white" : "border-[#cfc1ab]"
                    }`}
                  >
                    {active && <CheckIcon className="animate-pop h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-ink">{t.name}</span>
                    <span className={`text-xs font-medium ${!soldOut && t.left <= 20 ? "text-orange-600" : "text-muted"}`}>
                      {soldOut ? "Sold out" : t.left <= 20 ? `Only ${t.left} left` : `${t.left.toLocaleString()} available`}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-extrabold text-ink">{naira(t.priceKobo)}</span>
                    {t.priceKobo > 0 && <span className="block text-[11px] text-muted">+ {naira(ticketFee(t.priceKobo))} fee</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="card flex items-center justify-between gap-4 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-extrabold">Quantity</h2>
            <p className="text-xs text-muted">
              Up to {maxQty} {allowance < 10 && allowance <= tt.left ? "more for you" : "per order"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-full bg-page p-1.5 ring-1 ring-line">
            <button
              type="button"
              aria-label="Fewer tickets"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              disabled={qty <= 1}
              className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-sm ring-1 ring-line transition active:scale-90 disabled:opacity-40"
            >
              <MinusIcon className="h-4 w-4" />
            </button>
            <span key={qty} aria-live="polite" className="animate-pop w-9 text-center text-lg font-extrabold">
              {qty}
            </span>
            <button
              type="button"
              aria-label="More tickets"
              onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
              disabled={qty >= maxQty}
              className="primary-gradient grid h-10 w-10 place-items-center rounded-full text-white shadow-md transition active:scale-90 disabled:opacity-40"
            >
              <PlusIcon className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card overflow-hidden">
          <div className="p-5 sm:p-6">
            <h2 className="text-lg font-extrabold">Order summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">
                  {qty} × {tt.name}
                </dt>
                <dd className="font-semibold text-ink">{money(subtotal)}</dd>
              </div>
              {quote && discount > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">
                    Promo <span className="font-mono font-semibold text-ink">{quote.code}</span> ({quote.label})
                  </dt>
                  <dd className="font-semibold text-emerald-700">−{money(discount)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Service fee{fee > 0 ? ` (${SERVICE_FEE_PERCENT}%)` : ""}</dt>
                {fee > 0 ? <dd className="font-semibold text-ink">{money(fee)}</dd> : <dd className="font-semibold text-emerald-600">Free</dd>}
              </div>
              <div className="flex items-end justify-between gap-3 border-t border-dashed border-line pt-4">
                <dt className="font-bold text-ink">Total</dt>
                <dd key={total} className="animate-pop text-2xl font-extrabold tracking-tight text-ink">
                  {money(total)}
                </dd>
              </div>
            </dl>

            {paidTicket && (
              <div className="mt-4">
                {quote ? (
                  <p className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
                    <span className="flex items-center gap-1.5">
                      <CheckIcon className="h-4 w-4" /> <span className="font-mono font-bold">{quote.code}</span> applied
                    </span>
                    <button type="button" onClick={removePromo} className="text-xs font-semibold underline underline-offset-2">
                      Remove
                    </button>
                  </p>
                ) : promoOpen ? (
                  <form onSubmit={applyPromo} className="flex gap-2">
                    <input
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      maxLength={20}
                      placeholder="Promo code"
                      aria-label="Promo code"
                      autoCapitalize="characters"
                      autoComplete="off"
                      className="input font-mono uppercase"
                    />
                    <button disabled={promoBusy} className="shrink-0 rounded-xl bg-ink px-4 text-sm font-bold text-page disabled:opacity-50">
                      {promoBusy ? "…" : "Apply"}
                    </button>
                  </form>
                ) : (
                  <button type="button" onClick={() => setPromoOpen(true)} className="text-sm font-semibold text-brand-700 underline underline-offset-2">
                    Have a promo code?
                  </button>
                )}
                {promoError && !quote && <p className="mt-2 text-xs text-red-700">{promoError}</p>}
              </div>
            )}

            {error && <p className="animate-pop mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <button onClick={pay} disabled={loading || promoBusy || tt.left <= 0} className="btn-primary mt-5 w-full py-3.5 text-base">
              {loading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Please wait…
                </>
              ) : free ? (
                <>
                  <TicketIcon className="h-4 w-4" /> Get {qty > 1 ? `${qty} free tickets` : "free ticket"}
                </>
              ) : (
                <>
                  <LockIcon className="h-4 w-4" /> Pay {money(total)} securely
                </>
              )}
            </button>
            <p className="mt-3 text-center text-xs text-muted">
              Ordering as <span className="font-semibold text-ink">{email}</span>
            </p>
          </div>
          <ul className="space-y-2.5 border-t border-line bg-page px-5 py-4 text-xs text-muted sm:px-6">
            <li className="flex items-center gap-2.5">
              <LockIcon className="h-4 w-4 shrink-0 text-brand-600" /> Payments are processed securely by Avenz Lab, our payment partner
            </li>
            <li className="flex items-center gap-2.5">
              <SmartphoneIcon className="h-4 w-4 shrink-0 text-brand-600" /> Pay with card, bank transfer or USSD
            </li>
            <li className="flex items-center gap-2.5">
              <QrIcon className="h-4 w-4 shrink-0 text-brand-600" /> Your QR ticket appears in My Tickets right after
            </li>
            {!free && (
              <li className="flex items-center gap-2.5">
                <ClockIcon className="h-4 w-4 shrink-0 text-brand-600" /> We hold your tickets for 15 minutes while you pay
              </li>
            )}
          </ul>
        </div>
      </aside>
    </div>
  );
}
