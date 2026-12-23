"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CATEGORIES, eventTimesProblem, naira } from "@/lib/format";
import { buyerPrice, FREE_EVENT_FEE_KOBO, SERVICE_FEE_PERCENT } from "@/lib/pricing";
import FlyerUpload from "./FlyerUpload";
import { LockIcon, XIcon } from "./icons";

type TT = { id?: string; name: string; priceNaira: string; quantity: string; taken?: number };

export type EventFormInitial = {
  id: string;
  title: string;
  description: string;
  category: string;
  campus: string;
  venue: string;
  /** Lagos time, as YYYY-MM-DDTHH:mm (what datetime-local inputs use). */
  startsAt: string;
  endsAt: string;
  imageUrl: string;
  maxPerUser: number;
  ticketTypes: { id: string; name: string; priceNaira: number; quantity: number; taken: number }[];
};

/** A datetime-local value is a Lagos wall-clock time (every event is in Nigeria). */
const fromLagosInput = (v: string) => (v ? new Date(`${v}:00+01:00`).toISOString() : undefined);

/** "Runs for 5 hours", or what's wrong with the times; null until both are filled in. */
function howLong(start: string, end: string): { ok: boolean; text: string } | null {
  if (!start || !end) return null;
  const s = new Date(`${start}:00+01:00`);
  const e = new Date(`${end}:00+01:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  const problem = eventTimesProblem(s, e);
  if (problem) return { ok: false, text: problem };
  const mins = Math.round((e.getTime() - s.getTime()) / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rest = mins % 60;
  const parts = [
    days && `${days} ${days === 1 ? "day" : "days"}`,
    hours && `${hours} ${hours === 1 ? "hour" : "hours"}`,
    rest && `${rest} min`,
  ].filter(Boolean);
  return { ok: true, text: `Runs for ${parts.join(" ")}. It leaves Look4Event's lists when it ends.` };
}

/**
 * Create an event, or edit one (`initial`). `autoApprove`: admins' and verified organizers' events go live
 * straight away; everyone else's wait for review. `noFee`: admins don't pay the free-event fee (everyone else does).
 */
export default function EventForm({
  autoApprove = false,
  noFee = false,
  feeExempt = false,
  initial,
  campuses = [],
  defaultCampus,
}: {
  autoApprove?: boolean;
  noFee?: boolean;
  /** Doesn't need the free-event fee (already paid, or free since before the fee existed). */
  feeExempt?: boolean;
  initial?: EventFormInitial;
  campuses?: { code: string; name: string }[];
  defaultCampus?: string;
}) {
  const router = useRouter();
  const editing = Boolean(initial);
  const [ticketTypes, setTicketTypes] = useState<TT[]>(
    initial
      ? initial.ticketTypes.map((t) => ({ id: t.id, name: t.name, priceNaira: String(t.priceNaira), quantity: String(t.quantity), taken: t.taken }))
      : [{ name: "Regular", priceNaira: "2000", quantity: "100" }],
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? "");
  const runs = howLong(startsAt, endsAt);

  const needsFee = !noFee && !feeExempt && ticketTypes.length > 0 && ticketTypes.every((t) => Number(t.priceNaira) === 0);
  const submitLabelFee = needsFee ? ` and pay ${naira(FREE_EVENT_FEE_KOBO)}` : "";

  function updateTT(i: number, patch: Partial<TT>) {
    setTicketTypes((list) => list.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploading) return;
    setError("");
    setLoading(true);
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const res = await fetch(editing ? `/api/organizer/events/${initial!.id}` : "/api/events", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...f,
        startsAt: fromLagosInput(f.startsAt) ?? "",
        endsAt: fromLagosInput(f.endsAt) ?? "",
        maxPerUser: Number(f.maxPerUser) || undefined,
        ticketTypes: ticketTypes.map(({ taken: _taken, ...t }) => t),
      }),
    });
    const body = await res.json();
    setLoading(false);
    if (!res.ok) return setError(body.error);
    if (body.needsActivation || body.event?.status === "UNPAID") {
      // A free event: straight on to the N500 submission fee.
      const pay = await fetch(`/api/organizer/events/${body.event.id}/activate`, { method: "POST" });
      const payBody = await pay.json().catch(() => ({}));
      if (pay.ok && payBody.redirectUrl) {
        window.location.href = payBody.redirectUrl;
        return;
      }
    }
    router.push(`/organizer/events/${body.event.id}${editing ? "?saved=1" : ""}`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="card p-5 sm:p-6">
        <h2 className="font-bold">Event flyer</h2>
        <p className="mb-4 mt-0.5 text-sm text-muted">Optional. Without one, your event gets a cover in its type&apos;s colours.</p>
        <FlyerUpload onBusy={setUploading} initialUrl={initial?.imageUrl} />
      </section>

      <section className="card space-y-4 p-6">
        <div>
          <label className="label" htmlFor="title">Event name</label>
          <input id="title" name="title" required className="input" defaultValue={initial?.title} placeholder="e.g. Freshers' Night 2026" />
        </div>
        <div>
          <label className="label" htmlFor="description">Description</label>
          <textarea
            id="description"
            name="description"
            required
            rows={5}
            className="input"
            defaultValue={initial?.description}
            placeholder="What should guests expect? Dress code, lineup, rules…"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="category">Type</label>
            <select id="category" name="category" className="input" defaultValue={initial?.category}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          {campuses.length > 1 && (
            <div>
              <label className="label" htmlFor="campus">Campus</label>
              <select id="campus" name="campus" className="input" defaultValue={initial?.campus ?? defaultCampus}>
                {campuses.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="label" htmlFor="venue">Venue</label>
            <input id="venue" name="venue" required className="input" defaultValue={initial?.venue} placeholder="e.g. Main Auditorium, Ago-Iwoye" />
          </div>
          <div>
            <label className="label" htmlFor="startsAt">Starts (Nigerian time)</label>
            <input
              id="startsAt"
              name="startsAt"
              type="datetime-local"
              required
              className="input"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="endsAt">Ends (Nigerian time)</label>
            <input
              id="endsAt"
              name="endsAt"
              type="datetime-local"
              required
              className="input"
              min={startsAt || undefined}
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
            />
          </div>
          {runs && (
            <p className={`text-xs sm:col-span-2 ${runs.ok ? "text-muted" : "font-medium text-red-700"}`}>{runs.text}</p>
          )}
        </div>
        {editing && (
          <p className="text-xs text-muted">Changing the date, time or venue emails everyone who has a ticket.</p>
        )}
      </section>

      <section className="card space-y-3 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Ticket types</h2>
          <button
            type="button"
            className="btn-ghost py-1.5"
            disabled={ticketTypes.length >= 10}
            onClick={() => setTicketTypes((l) => [...l, { name: "VIP", priceNaira: "5000", quantity: "20" }])}
          >
            + Add type
          </button>
        </div>
        <p className="text-sm text-muted">
          Set price to 0 for free tickets. You get the full price; buyers pay a {SERVICE_FEE_PERCENT}% service fee on top.
          {editing ? " Once a ticket type has buyers, its price is locked and its quantity can't go below what's sold." : ""}
        </p>
        {needsFee && (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <strong>Free events cost {naira(FREE_EVENT_FEE_KOBO)} to submit.</strong> You&apos;ll pay it online next;{" "}
            {autoApprove
              ? "then your event goes live."
              : "then an admin reviews your event. If it isn't approved, you can fix it and resubmit without paying again."}
          </p>
        )}
        {ticketTypes.map((t, i) => {
          const locked = Boolean(t.taken);
          return (
            <div
              key={t.id ?? `new-${i}`}
              className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_110px_90px_auto] sm:rounded-none sm:border-0 sm:p-0"
            >
              {/* On phones every row shows its labels; on wider screens only the first row does. */}
              <div className="col-span-3 sm:col-span-1">
                <span className={`label ${i === 0 ? "" : "sm:hidden"}`}>Name</span>
                <input className="input" value={t.name} required maxLength={60} onChange={(e) => updateTT(i, { name: e.target.value })} />
              </div>
              <div>
                <span className={`label ${i === 0 ? "" : "sm:hidden"}`}>Price (₦)</span>
                <div className="relative">
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={t.priceNaira}
                    required
                    disabled={locked}
                    title={locked ? "This ticket type has buyers, so its price can't change" : undefined}
                    onChange={(e) => updateTT(i, { priceNaira: e.target.value })}
                  />
                  {locked && <LockIcon className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />}
                </div>
              </div>
              <div>
                <span className={`label ${i === 0 ? "" : "sm:hidden"}`}>Qty</span>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={Math.max(1, t.taken ?? 0)}
                  value={t.quantity}
                  required
                  onChange={(e) => updateTT(i, { quantity: e.target.value })}
                />
              </div>
              <button
                type="button"
                aria-label="Remove ticket type"
                disabled={ticketTypes.length === 1 || locked}
                title={locked ? "This ticket type has buyers, so it can't be removed" : undefined}
                onClick={() => setTicketTypes((l) => l.filter((_, j) => j !== i))}
                className="btn-ghost h-[46px] px-3 sm:h-[42px]"
              >
                <XIcon className="h-4 w-4" />
              </button>
              {Number(t.priceNaira) > 0 && (
                <p className="col-span-3 text-xs text-muted sm:col-span-4">
                  Buyers pay {naira(buyerPrice(Math.round(Number(t.priceNaira) * 100)))}; you get {naira(Math.round(Number(t.priceNaira) * 100))}
                </p>
              )}
              {locked && <p className="col-span-3 text-xs text-muted sm:col-span-4">{t.taken} sold or being paid for</p>}
            </div>
          );
        })}
        <div className="border-t border-line pt-4">
          <label className="label" htmlFor="maxPerUser">Most tickets one person can get</label>
          <input
            id="maxPerUser"
            name="maxPerUser"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            defaultValue={initial?.maxPerUser ?? 10}
            className="input max-w-[8rem]"
          />
          <p className="mt-1 text-xs text-muted">For free events, a low number (like 2) stops one person claiming everything.</p>
        </div>
      </section>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={loading || uploading} className="btn-primary w-full py-3">
        {uploading
          ? "Waiting for the flyer…"
          : loading
            ? "Saving…"
            : editing
              ? `Save changes${submitLabelFee}`
              : needsFee
                ? `Continue to pay ${naira(FREE_EVENT_FEE_KOBO)}`
                : autoApprove
                  ? "Publish event"
                  : "Submit event for review"}
      </button>
    </form>
  );
}
