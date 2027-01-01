"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LockIcon } from "./icons";

/** A 4-digit PIN box: hidden digits, number pad on phones, and never saved or filled in by the browser. */
export function PinField({
  id,
  label,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        data-1p-ignore
        data-lpignore="true"
        maxLength={4}
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
        className="input font-mono text-lg tracking-[0.5em]"
      />
    </div>
  );
}

type Mode = "create" | "change" | "reset";

/** Creates, changes or resets the withdrawal PIN (asked for on every withdrawal and bank account change). */
export default function PinForm({ isSet, needsPassword }: { isSet: boolean; needsPassword: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const showing: Mode | null = isSet ? (mode === "create" ? null : mode) : "create";

  function open(next: Mode | null) {
    setMode(next);
    setMsg(null);
    setPassword("");
    setCurrent("");
    setCode("");
    setPin("");
    setAgain("");
  }

  async function send(url: string, method: string, data?: object) {
    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return body;
      setMsg({ ok: false, text: body.error ?? "Something went wrong. Try again." });
    } catch {
      setMsg({ ok: false, text: "The connection dropped. Try again." });
    } finally {
      setLoading(false);
    }
    return null;
  }

  async function forgot() {
    const body = await send("/api/organizer/pin/reset-code", "POST");
    if (!body) return;
    open("reset");
    setSentTo(body.sentTo);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pin !== again) return setMsg({ ok: false, text: "The two PINs don't match" });
    const proof = showing === "change" ? { currentPin: current } : showing === "reset" ? { code } : needsPassword ? { password } : {};
    if (!(await send("/api/organizer/pin", "PUT", { pin, ...proof }))) return;
    open(null);
    setMsg({ ok: true, text: "PIN saved. You'll need it for every withdrawal." });
    router.refresh();
  }

  const message = msg && (
    <p role="status" className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
      {msg.text}
    </p>
  );

  if (!showing) {
    return (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent">
          <LockIcon className="h-4 w-4" /> Your PIN is on
        </p>
        {message}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => open("change")} disabled={loading} className="btn-ghost">
            Change PIN
          </button>
          <button type="button" onClick={forgot} disabled={loading} className="btn-ghost">
            {loading ? "Sending a code…" : "Forgot PIN"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {showing === "create" && needsPassword && (
        <div>
          <label className="label" htmlFor="pin-password">
            Your Look4Event password
          </label>
          <input
            id="pin-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
          />
        </div>
      )}
      {showing === "change" && <PinField id="pin-current" label="PIN you use now" value={current} onChange={setCurrent} autoFocus />}
      {showing === "reset" && (
        <div>
          <label className="label" htmlFor="pin-code">
            6-digit code sent to {sentTo}
          </label>
          <input
            id="pin-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="input font-mono text-lg tracking-[0.3em]"
          />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <PinField id="pin-new" label="New 4-digit PIN" value={pin} onChange={setPin} />
        <PinField id="pin-again" label="Type it again" value={again} onChange={setAgain} />
      </div>
      {message}
      <div className="flex gap-2">
        <button disabled={loading || pin.length !== 4 || again.length !== 4} className="btn-primary">
          {loading ? "Saving…" : showing === "create" ? "Create PIN" : "Save new PIN"}
        </button>
        {isSet && (
          <button type="button" onClick={() => open(null)} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
