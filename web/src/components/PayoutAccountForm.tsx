"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon } from "./icons";

type Bank = { name: string; code: string };
type Account = { bankCode: string; bankName: string; accountNumber: string; accountName: string; subaccountCode: string | null };

/** Choose the bank account earnings are paid to. The account name is looked up from the bank before saving. */
export default function PayoutAccountForm({ initial, paystack }: { initial: Account | null; paystack: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!initial);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bankCode, setBankCode] = useState(initial?.bankCode ?? "");
  const [number, setNumber] = useState(initial?.accountNumber ?? "");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!editing || banks.length) return;
    fetch("/api/banks")
      .then((r) => r.json())
      .then((b) => setBanks(b.banks ?? []))
      .catch(() => setError("Couldn't load the list of banks. Refresh to try again."));
  }, [editing, banks.length]);

  // Look the name up as soon as there's a bank and 10 digits.
  useEffect(() => {
    setName("");
    if (!editing || !bankCode || !/^\d{10}$/.test(number)) return;
    let stale = false;
    fetch("/api/organizer/payout-account", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bankCode, accountNumber: number, lookupOnly: true }),
    })
      .then(async (r) => ({ ok: r.ok, body: await r.json() }))
      .then(({ ok, body }) => {
        if (stale) return;
        if (ok) {
          setName(body.accountName);
          setError("");
        } else setError(body.error);
      });
    return () => {
      stale = true;
    };
  }, [editing, bankCode, number]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/organizer/payout-account", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bankCode, accountNumber: number }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error);
    setEditing(false);
    router.refresh();
  }

  if (!editing && initial) {
    return (
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{initial.accountName}</p>
          <p className="text-sm text-muted">
            {initial.bankName} · ••••{initial.accountNumber.slice(-4)}
          </p>
          {initial.subaccountCode && (
            <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-accent">
              <CheckIcon className="h-3.5 w-3.5" /> Paystack pays your share of each sale straight to this account
            </p>
          )}
        </div>
        <button type="button" onClick={() => setEditing(true)} className="btn-ghost">
          Change
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="bank">Bank</label>
          <select id="bank" required value={bankCode} onChange={(e) => setBankCode(e.target.value)} className="input">
            <option value="">{banks.length ? "Choose your bank" : "Loading banks…"}</option>
            {banks.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="acct">Account number</label>
          <input
            id="acct"
            required
            inputMode="numeric"
            maxLength={10}
            value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))}
            className="input font-mono"
            placeholder="10 digits"
          />
        </div>
      </div>
      {name && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckIcon className="h-4 w-4" /> {name}
        </p>
      )}
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <p className="text-xs text-muted">
        {paystack
          ? "Once saved, Paystack sends your share of each ticket sale to this account automatically (usually the next working day)."
          : "Look4Event pays your earnings to this account by bank transfer."}{" "}
        It must be in your name or your organization&apos;s.
      </p>
      <div className="flex gap-2">
        <button disabled={loading || !name} className="btn-primary">
          {loading ? "Saving…" : "Save account"}
        </button>
        {initial && (
          <button type="button" onClick={() => setEditing(false)} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
