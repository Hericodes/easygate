"use client";

import { useState } from "react";
import { TrashIcon, UserPlusIcon } from "./icons";

type Staff = { id: string; user: { id: string; name: string; email: string } };

/** Door staff for an event: people who can scan tickets but can't see sales or edit the event. */
export default function StaffPanel({ eventId, initial }: { eventId: string; initial: Staff[] }) {
  const [staff, setStaff] = useState(initial);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch(`/api/organizer/events/${eventId}/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const body = await res.json();
    setLoading(false);
    if (!res.ok) return setError(body.error);
    setStaff((s) => [...s, body.staff]);
    setEmail("");
  }

  async function remove(userId: string) {
    const res = await fetch(`/api/organizer/events/${eventId}/staff?userId=${userId}`, { method: "DELETE" });
    if (res.ok) setStaff((s) => s.filter((x) => x.user.id !== userId));
  }

  return (
    <section className="card p-5">
      <h2 className="font-bold">Door staff</h2>
      <p className="mt-0.5 text-sm text-muted">
        Friends who scan tickets at the gate. They only get the scanner for this event, not your sales or guest emails.
      </p>
      {staff.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl ring-1 ring-line">
          {staff.map((s) => (
            <li key={s.user.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{s.user.name}</p>
                <p className="truncate text-xs text-muted">{s.user.email}</p>
              </div>
              <button type="button" onClick={() => remove(s.user.id)} aria-label={`Remove ${s.user.name}`} className="btn-ghost h-8 px-2.5 text-red-600">
                <TrashIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Their Look4Event email"
          aria-label="Door staff email"
          className="input"
        />
        <button disabled={loading} className="btn-primary shrink-0 px-4">
          <UserPlusIcon className="h-4 w-4" /> Add
        </button>
      </form>
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
