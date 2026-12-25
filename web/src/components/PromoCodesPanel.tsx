"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, PlusIcon, TrashIcon } from "./icons";
import type { PromoCodeView } from "@/lib/promo";

type PaidType = { id: string; name: string };

const naira = (k: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(k / 100);
const discountText = (c: PromoCodeView) => (c.percentOff ? `${c.percentOff}% off` : `${naira(c.amountOffKobo ?? 0)} off`);
const endText = (iso: string) =>
  new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/**
 * Promo codes for an event's paid tickets: percent off (up to 90%) or naira off. Buyers type the code at checkout;
 * the discount comes off the ticket price (the organizer's share) and the service fee is worked out on what's left.
 */
export default function PromoCodesPanel({ eventId, paidTypes, initial }: { eventId: string; paidTypes: PaidType[]; initial: PromoCodeView[] }) {
  const [codes, setCodes] = useState(initial);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "naira">("percent");
  const [value, setValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [types, setTypes] = useState<string[]>(paidTypes.map((t) => t.id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const typeName = new Map(paidTypes.map((t) => [t.id, t.name]));

  async function send(method: string, body?: unknown, query = "") {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/promo-codes${query}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return false;
      }
      setCodes(data.codes);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!types.length) return setError("Choose at least one ticket type");
    const ok = await send("POST", {
      code,
      kind,
      value,
      maxUses: maxUses || null,
      // The time picked is in the organizer's own time zone; the browser turns it into an exact moment.
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      ticketTypeIds: types,
    });
    if (ok) {
      setCode("");
      setValue("");
      setMaxUses("");
      setEndsAt("");
      setTypes(paidTypes.map((t) => t.id));
      setOpen(false);
    }
  }

  async function copy(text: string) {
    await navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(""), 1500);
  }

  if (!paidTypes.length) return null;

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">Promo codes</h2>
          <p className="mt-0.5 text-sm text-muted">Give buyers a discount, e.g. EARLYBIRD for 20% off. It comes off your ticket price.</p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="btn-primary shrink-0 px-4">
            <PlusIcon className="h-4 w-4" /> New code
          </button>
        )}
      </div>

      {codes.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {codes.map((c) => {
            const expired = c.endsAt !== null && new Date(c.endsAt).getTime() <= Date.now();
            const usedUp = c.maxUses !== null && c.used >= c.maxUses;
            const status = !c.active ? "Paused" : expired ? "Ended" : usedUp ? "Used up" : "Active";
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => copy(c.code)} className="inline-flex items-center gap-1.5 font-mono font-bold text-ink hover:text-brand-600" aria-label={`Copy ${c.code}`}>
                    {c.code}
                    {copied === c.code ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5 text-muted" />}
                  </button>
                  <p className="text-xs text-muted">
                    {discountText(c)}
                    {" · "}
                    {c.ticketTypeIds.length ? c.ticketTypeIds.map((t) => typeName.get(t) ?? "Removed ticket").join(", ") : "All paid tickets"}
                    {c.endsAt && ` · ${expired ? "ended" : "until"} ${endText(c.endsAt)}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tabular-nums font-semibold text-ink">
                    {c.used.toLocaleString()}
                    {c.maxUses !== null && ` / ${c.maxUses.toLocaleString()}`} used
                  </p>
                  {c.discountGivenKobo > 0 && <p className="text-xs text-muted">{naira(c.discountGivenKobo)} off given</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-sand text-muted"}`}>{status}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send("PATCH", { codeId: c.id, active: !c.active })}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page disabled:opacity-50"
                  >
                    {c.active ? "Pause" : "Turn on"}
                  </button>
                  {c.used === 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => confirm(`Delete ${c.code}?`) && send("DELETE", undefined, `?codeId=${c.id}`)}
                      aria-label={`Delete ${c.code}`}
                      className="text-muted hover:text-red-600 disabled:opacity-50"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <form onSubmit={add} className="mt-4 space-y-3 rounded-2xl bg-page p-4 ring-1 ring-line">
          <label className="block text-sm font-semibold">
            Code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
              required
              minLength={3}
              maxLength={20}
              placeholder="EARLYBIRD"
              className="input mt-1 font-mono uppercase"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset>
              <legend className="text-sm font-semibold">Discount</legend>
              <div className="mt-1 flex rounded-xl bg-white p-1 ring-1 ring-line">
                {(["percent", "naira"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    aria-pressed={kind === k}
                    className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${kind === k ? "bg-ink text-page" : "text-muted"}`}
                  >
                    {k === "percent" ? "% off" : "₦ off"}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block text-sm font-semibold">
              {kind === "percent" ? "Percent off (up to 90)" : "Naira off each ticket"}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={kind === "percent" ? 90 : undefined}
                step={1}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
                placeholder={kind === "percent" ? "20" : "500"}
                className="input mt-1"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Uses <span className="font-normal text-muted">(optional)</span>
              <input type="number" inputMode="numeric" min={1} step={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="No limit" className="input mt-1" />
              <span className="mt-1 block text-xs font-normal text-muted">Counted per ticket, e.g. 50 = the first 50 tickets.</span>
            </label>
            <label className="block text-sm font-semibold">
              Ends <span className="font-normal text-muted">(optional)</span>
              <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="input mt-1" />
            </label>
          </div>
          {paidTypes.length > 1 && (
            <fieldset>
              <legend className="text-sm font-semibold">Works on</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {paidTypes.map((t) => {
                  const on = types.includes(t.id);
                  return (
                    <label key={t.id} className={`flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-sm ring-1 ${on ? "bg-white font-semibold ring-brand-400" : "ring-line"}`}>
                      <input type="checkbox" checked={on} onChange={() => setTypes((s) => (on ? s.filter((x) => x !== t.id) : [...s, t.id]))} className="accent-brand-600" />
                      {t.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <p className="text-xs text-muted">
            A code never takes more than 90% off a ticket. Buyers pay the 7% service fee on the discounted price, and you get the discounted price.
          </p>
          <div className="flex gap-2">
            <button disabled={busy} className="btn-primary px-4">
              {busy ? "Saving…" : "Create code"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setError(""); }} className="rounded-xl px-4 text-sm font-semibold text-muted hover:text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}

      {codes.length === 0 && !open && <p className="mt-3 text-sm text-muted">No codes yet.</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
