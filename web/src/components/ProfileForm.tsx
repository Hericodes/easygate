"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Profile = { name: string; email: string; phone: string; bio: string; campus: string };

/**
 * Name, email, phone; plus campus (only when there's more than one) and a short bio
 * (organizers: it shows on their public page).
 */
export default function ProfileForm({
  initial,
  campuses = [],
  showBio = false,
}: {
  initial: Profile;
  campuses?: { code: string; name: string }[];
  showBio?: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMsg(null);
    setLoading(true);
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const body = await res.json();
    setLoading(false);
    if (!res.ok) return setMsg({ ok: false, text: body.error });
    setMsg({
      ok: true,
      text: data.email.trim().toLowerCase() !== initial.email ? "Saved. Check your new inbox for a link to confirm the address." : "Profile saved",
    });
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label" htmlFor="name">Full name</label>
        <input id="name" name="name" required defaultValue={initial.name} className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required defaultValue={initial.email} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone (optional)</label>
          <input id="phone" name="phone" type="tel" defaultValue={initial.phone} placeholder="0803 123 4567" className="input" />
        </div>
      </div>
      {campuses.length > 1 && (
        <div>
          <label className="label" htmlFor="campus">Your campus</label>
          <select id="campus" name="campus" defaultValue={initial.campus} className="input">
            {campuses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {showBio && (
        <div>
          <label className="label" htmlFor="bio">About you (shown on your organizer page)</label>
          <textarea id="bio" name="bio" rows={3} maxLength={300} defaultValue={initial.bio} placeholder="Who you are and what you host" className="input py-3" />
        </div>
      )}
      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {msg.text}
        </p>
      )}
      <button disabled={loading} className="btn-primary">{loading ? "Saving…" : "Save changes"}</button>
    </form>
  );
}
