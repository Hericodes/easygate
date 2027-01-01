"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CATEGORIES, eventTimesProblem, naira } from "@/lib/format";
import { buyerPrice, FREE_EVENT_FEE_KOBO, onlineFeeTier, ONLINE_EVENT_FEE_TIERS, SERVICE_FEE_PERCENT } from "@/lib/pricing";
import FlyerUpload from "./FlyerUpload";
import { GlobeIcon, KeyIcon, LockIcon, MapPinIcon, XIcon } from "./icons";

type TT = { id?: string; name: string; priceNaira: string; quantity: string; taken?: number };
type Access = "PUBLIC" | "CODE" | "PRIVATE";
type LinkMode = "PERSONAL" | "SHARED";

const ACCESS_OPTIONS: { value: Access; title: string; text: string; icon: React.ReactNode }[] = [
  { value: "PUBLIC", title: "Public", text: "Listed on Look4Event. Anyone can get tickets.", icon: <MapPinIcon className="h-5 w-5" /> },
  { value: "CODE", title: "Public + code", text: "Anyone can see it; only people with your code can register. Online.", icon: <KeyIcon className="h-5 w-5" /> },
  { value: "PRIVATE", title: "Private", text: "Hidden. Only people with your invite link can see it and register. Online.", icon: <LockIcon className="h-5 w-5" /> },
];

const tierText = (t: (typeof ONLINE_EVENT_FEE_TIERS)[number], prev?: number) =>
  t.upTo === Infinity ? `over ${prev} guests` : `up to ${t.upTo} guests`;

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
  access: Access;
  linkMode: LinkMode | null;
  meetingUrl: string;
  /** Lagos time, like startsAt; "" for none. */
  registrationClosesAt: string;
  /** Private and code-only events: guests must log in to register. */
  guestsNeedAccount: boolean;
  /** Guests registered so far (private and code-only events). */
  guests: number;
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
  feePaidKobo = 0,
  initial,
  campuses = [],
  defaultCampus,
}: {
  autoApprove?: boolean;
  noFee?: boolean;
  /** Doesn't need the free-event fee (already paid, or free since before the fee existed). */
  feeExempt?: boolean;
  /** Hosting fees already paid for this event (an online event's fee goes by its guest limit). */
  feePaidKobo?: number;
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
  const [access, setAccess] = useState<Access>(initial?.access ?? "PUBLIC");
  const [linkMode, setLinkMode] = useState<LinkMode>(initial?.linkMode ?? "PERSONAL");
  const [needAccount, setNeedAccount] = useState(initial?.guestsNeedAccount ?? false);
  const online = access !== "PUBLIC";
  // Private and code-only events have one "Guest" ticket type; its quantity is the guest limit.
  const [guestLimit, setGuestLimit] = useState(String(initial?.access && initial.access !== "PUBLIC" ? (initial.ticketTypes[0]?.quantity ?? 50) : 50));
  // What each guest pays (0 = free). Locked once someone has a place.
  const [guestPrice, setGuestPrice] = useState(String(initial?.access && initial.access !== "PUBLIC" ? (initial.ticketTypes[0]?.priceNaira ?? 0) : 0));
  const guestPriceKobo = Math.round((Number(guestPrice) || 0) * 100);
  const guestsTaken = initial?.access !== "PUBLIC" ? (initial?.ticketTypes[0]?.taken ?? 0) : 0;
  const [topUp, setTopUp] = useState<{ access: Access; guests: number; amountKobo: number } | null>(null);

  const allFree = ticketTypes.length > 0 && ticketTypes.every((t) => Number(t.priceNaira) === 0);
  // What's left to pay. Public: N500 for a free event. Online and free: the guest-limit tier, less anything paid before.
  const onlineFee = guestPriceKobo > 0 ? 0 : onlineFeeTier(Math.max(1, Number(guestLimit) || 1)).feeKobo;
  const feeDue = noFee ? 0 : online ? Math.max(0, onlineFee - feePaidKobo) : !feeExempt && allFree ? FREE_EVENT_FEE_KOBO : 0;
  // A bigger fee on an event that already paid one is paid separately, before saving (the server asks).
  const needsFee = feeDue > 0 && !(online && feePaidKobo > 0);
  const submitLabelFee = needsFee ? ` and pay ${naira(feeDue)}` : "";

  function updateTT(i: number, patch: Partial<TT>) {
    setTicketTypes((list) => list.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploading) return;
    if (editing && initial && initial.guests > 0 && initial.access !== access) {
      const ok = confirm(
        `${initial.guests} ${initial.guests === 1 ? "guest has" : "guests have"} registered. They keep their places and guest pages. ` +
          (access === "PRIVATE" ? "From now on, people need an invite link to see the event." : "From now on, anyone can see the event and people need a code to register."),
      );
      if (!ok) return;
    }
    if (editing && initial?.access === "PRIVATE" && access === "PRIVATE" && initial.linkMode && initial.linkMode !== linkMode) {
      const ok = confirm(
        linkMode === "SHARED"
          ? "Personal invite links that haven't been used will stop working. Guests who registered keep their places."
          : "The shared link will stop working. Guests who registered keep their places.",
      );
      if (!ok) return;
    }
    setError("");
    setTopUp(null);
    setLoading(true);
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const guestTypes = [
      { id: initial?.access !== "PUBLIC" ? initial?.ticketTypes[0]?.id : undefined, name: initial?.access !== "PUBLIC" ? (initial?.ticketTypes[0]?.name ?? "Guest") : "Guest", priceNaira: guestPrice || "0", quantity: guestLimit },
    ].map(({ id, ...t }) => (id ? { id, ...t } : t));
    const res = await fetch(editing ? `/api/organizer/events/${initial!.id}` : "/api/events", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...f,
        startsAt: fromLagosInput(f.startsAt) ?? "",
        endsAt: fromLagosInput(f.endsAt) ?? "",
        maxPerUser: Number(f.maxPerUser) || undefined,
        ticketTypes: online ? guestTypes : ticketTypes.map(({ taken: _taken, ...t }) => t),
        access,
        linkMode: access === "PRIVATE" ? linkMode : null,
        venue: online ? "" : f.venue,
        meetingUrl: online ? (f.meetingUrl ?? "") : null,
        registrationClosesAt: online ? (fromLagosInput(f.registrationClosesAt ?? "") ?? null) : null,
        guestsNeedAccount: online ? needAccount : false,
      }),
    });
    const body = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(body.error);
      if (body.topUp) setTopUp(body.topUp);
      return;
    }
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

  /** The edit needs a bigger hosting fee: pay the difference, then come back and save again. */
  async function payTopUp() {
    if (!topUp || !initial) return;
    setLoading(true);
    const res = await fetch(`/api/organizer/events/${initial.id}/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topUp: { access: topUp.access, guests: topUp.guests } }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    if (res.ok && body.redirectUrl) window.location.href = body.redirectUrl;
    else setError(body.error ?? "We couldn't start the payment. Please try again.");
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="card p-5 sm:p-6">
        <h2 className="font-bold">Event flyer</h2>
        <p className="mb-4 mt-0.5 text-sm text-muted">Optional. Without one, your event gets a cover in its type&apos;s colours.</p>
        <FlyerUpload onBusy={setUploading} initialUrl={initial?.imageUrl} />
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="font-bold">Who can come?</h2>
          <p className="mt-0.5 text-sm text-muted">Public + code and Private events happen online; guests register with their name and email.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Who can come">
          {ACCESS_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={access === o.value}
              onClick={() => setAccess(o.value)}
              className={`rounded-2xl p-3.5 text-left ring-1 transition-colors ${access === o.value ? "bg-brand-50 ring-2 ring-brand-500" : "ring-line hover:bg-page"}`}
            >
              <span className={access === o.value ? "text-brand-700" : "text-muted"}>{o.icon}</span>
              <span className="mt-2 block font-bold text-ink">{o.title}</span>
              <span className="mt-0.5 block text-xs leading-snug text-muted">{o.text}</span>
            </button>
          ))}
        </div>
        {access === "PRIVATE" && (
          <fieldset className="rounded-2xl bg-page p-4 ring-1 ring-line">
            <legend className="sr-only">Invite links</legend>
            <p className="text-sm font-semibold">Invite links</p>
            <label className="mt-2 flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="radio" name="linkModeChoice" className="mt-1" checked={linkMode === "PERSONAL"} onChange={() => setLinkMode("PERSONAL")} />
              <span>
                <span className="font-semibold">A personal link for each guest</span> <span className="text-xs text-muted">(recommended)</span>
                <span className="block text-xs text-muted">You add guests&apos; emails. Each link registers one person and can be cancelled or replaced.</span>
              </span>
            </label>
            <label className="mt-2 flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="radio" name="linkModeChoice" className="mt-1" checked={linkMode === "SHARED"} onChange={() => setLinkMode("SHARED")} />
              <span>
                <span className="font-semibold">One shared link for everyone</span>
                <span className="block text-xs text-muted">Easy to post in a group chat, but anyone it&apos;s forwarded to can register too. You can switch it off or replace it.</span>
              </span>
            </label>
          </fieldset>
        )}
        {online && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="meetingUrl">
                Meeting link <span className="font-normal text-muted">(you can add it later)</span>
              </label>
              <input
                id="meetingUrl"
                name="meetingUrl"
                type="url"
                inputMode="url"
                maxLength={500}
                className="input"
                defaultValue={initial?.meetingUrl}
                placeholder="https://meet.google.com/… or a Zoom or Teams link"
              />
              <p className="mt-1 text-xs text-muted">Only registered guests see it, on their guest page.</p>
            </div>
            <div>
              <label className="label" htmlFor="registrationClosesAt">
                Registration closes <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="registrationClosesAt"
                name="registrationClosesAt"
                type="datetime-local"
                className="input"
                max={endsAt || undefined}
                defaultValue={initial?.registrationClosesAt}
              />
              <p className="mt-1 text-xs text-muted">Nigerian time. Leave empty to take guests until the event ends.</p>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-page p-4 text-sm ring-1 ring-line sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={needAccount} onChange={(e) => setNeedAccount(e.target.checked)} />
              <span>
                <span className="font-semibold">Guests must log in to register</span>
                <span className="block text-xs text-muted">
                  They&apos;ll need a free Look4Event account with a confirmed email, so you know each email is really theirs. Leave it off
                  to let people register with just their name and email (easier, and more people sign up). Logged-in guests register
                  in one tap either way.
                </span>
              </span>
            </label>
          </div>
        )}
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
          {online ? (
            <p className="flex items-center gap-2 text-sm text-muted sm:col-span-2">
              <GlobeIcon className="h-4 w-4" /> Online event: guests get the meeting link after they register.
            </p>
          ) : (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="venue">Venue</label>
              <input id="venue" name="venue" required className="input" defaultValue={initial?.venue === "Online" ? "" : initial?.venue} placeholder="e.g. Main Auditorium, Ago-Iwoye" />
            </div>
          )}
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
        {editing && !online && (
          <p className="text-xs text-muted">Changing the date, time or venue emails everyone who has a ticket.</p>
        )}
      </section>

      {online && (
        <section className="card space-y-3 p-6">
          <h2 className="font-bold">Guests</h2>
          <div>
            <label className="label" htmlFor="guestLimit">Most guests who can register</label>
            <input
              id="guestLimit"
              type="number"
              inputMode="numeric"
              min={Math.max(1, guestsTaken)}
              max={100000}
              required
              value={guestLimit}
              onChange={(e) => setGuestLimit(e.target.value)}
              className="input max-w-[10rem]"
            />
            {guestsTaken > 0 && <p className="mt-1 text-xs text-muted">{guestsTaken} registered so far, so it can&apos;t go below that.</p>}
          </div>
          <div>
            <label className="label" htmlFor="guestPrice">Price per guest (₦)</label>
            <div className="relative max-w-[10rem]">
              <input
                id="guestPrice"
                type="number"
                inputMode="numeric"
                min={0}
                required
                disabled={guestsTaken > 0}
                value={guestPrice}
                onChange={(e) => setGuestPrice(e.target.value)}
                className="input"
              />
              {guestsTaken > 0 && <LockIcon className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />}
            </div>
            <p className="mt-1 text-xs text-muted">
              {guestsTaken > 0
                ? "Someone already has a place, so the price can't change."
                : guestPriceKobo > 0
                  ? `Guests pay ${naira(buyerPrice(guestPriceKobo))}; you get ${naira(guestPriceKobo)}.`
                  : "Use 0 for a free event."}
            </p>
          </div>
          <p className="text-sm text-muted">
            {guestPriceKobo > 0
              ? "Guests log in and pay, then get the meeting link. Each person gets one place. No hosting fee for paid events."
              : "Registration is free for guests. Each person registers once, with their email."}
          </p>
          {!noFee && guestPriceKobo === 0 && (
            <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <p>
                <strong>Hosting fee: {naira(onlineFee)}</strong> for {tierText(onlineFeeTier(Math.max(1, Number(guestLimit) || 1)), 300)}.
                {feePaidKobo > 0 ? (feeDue > 0 ? ` You've paid ${naira(feePaidKobo)}; raising the limit this far costs ${naira(feeDue)} more.` : " Already paid.") : ""}
              </p>
              <p className="mt-1 text-xs">
                {ONLINE_EVENT_FEE_TIERS.map((t, i) => `${naira(t.feeKobo)} ${tierText(t, ONLINE_EVENT_FEE_TIERS[i - 1]?.upTo)}`).join(" · ")}
              </p>
            </div>
          )}
        </section>
      )}

      {!online && (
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
      )}

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          <p>{error}</p>
          {topUp && (
            <button type="button" onClick={payTopUp} disabled={loading} className="btn-primary mt-2">
              Pay {naira(topUp.amountKobo)}
            </button>
          )}
        </div>
      )}
      <button disabled={loading || uploading} className="btn-primary w-full py-3">
        {uploading
          ? "Waiting for the flyer…"
          : loading
            ? "Saving…"
            : editing
              ? `Save changes${submitLabelFee}`
              : needsFee
                ? `Continue to pay ${naira(feeDue)}`
                : autoApprove
                  ? "Publish event"
                  : "Submit event for review"}
      </button>
    </form>
  );
}
