"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, LinkIcon, TrashIcon } from "./icons";

type Link = { id: string; code: string; label: string; clicks: number; orders: number; tickets: number; revenueKobo: number };

const naira = (k: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(k / 100);

/**
 * Share links per channel ("Instagram bio", "Hall WhatsApp group"…). Each counts clicks and the
 * tickets bought within 7 days of clicking, so organizers see where their buyers come from.
 */
export default function TrackingLinksPanel({ eventId, origin, initial }: { eventId: string; origin: string; initial: Link[] }) {
  const [links, setLinks] = useState(initial);
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch(`/api/organizer/events/${eventId}/links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    });
    const body = await res.json();
    if (!res.ok) return setError(body.error);
    setLinks((l) => [...l, { ...body.link, orders: 0, tickets: 0, revenueKobo: 0 }]);
    setLabel("");
  }

  async function remove(id: string) {
    if (!confirm("Delete this link? People who open it will be sent to the events list instead.")) return;
    const res = await fetch(`/api/organizer/events/${eventId}/links?linkId=${id}`, { method: "DELETE" });
    if (res.ok) setLinks((l) => l.filter((x) => x.id !== id));
  }

  async function copy(code: string) {
    await navigator.clipboard?.writeText(`${origin}/go/${code}`);
    setCopied(code);
    setTimeout(() => setCopied(""), 1500);
  }

  return (
    <section className="card p-5">
      <h2 className="font-bold">Share links</h2>
      <p className="mt-0.5 text-sm text-muted">
        Make one link per place you post (Instagram, a WhatsApp group, a friend promoting for you) to see which brings buyers.
      </p>
      {links.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-2 font-medium">Link</th>
                <th className="py-2 text-right font-medium">Clicks</th>
                <th className="py-2 text-right font-medium">Tickets</th>
                <th className="py-2 text-right font-medium">Revenue</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {links.map((l) => (
                <tr key={l.id} className="border-t border-line">
                  <td className="py-2.5 pr-2">
                    <p className="font-semibold text-ink">{l.label}</p>
                    <button type="button" onClick={() => copy(l.code)} className="inline-flex items-center gap-1 font-mono text-xs text-muted hover:text-brand-600">
                      {copied === l.code ? <CheckIcon className="h-3 w-3" /> : <CopyIcon className="h-3 w-3" />}
                      {origin.replace(/^https?:\/\//, "")}/go/{l.code}
                    </button>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{l.clicks.toLocaleString()}</td>
                  <td className="py-2.5 text-right tabular-nums">{l.tickets.toLocaleString()}</td>
                  <td className="py-2.5 text-right tabular-nums">{naira(l.revenueKobo)}</td>
                  <td className="py-2.5 pl-2 text-right">
                    <button type="button" onClick={() => remove(l.id)} aria-label={`Delete ${l.label}`} className="text-muted hover:text-red-600">
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={40} placeholder="e.g. Instagram bio" aria-label="Link name" className="input" />
        <button className="btn-primary shrink-0 px-4">
          <LinkIcon className="h-4 w-4" /> Make link
        </button>
      </form>
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
