"use client";

import { useState } from "react";
import type { AccessCodeView, InviteView, SharedLinkView } from "@/lib/event-access";
import { AlertIcon, CheckIcon, CopyIcon, PlusIcon, RefreshIcon, SendIcon, TrashIcon, XIcon } from "./icons";

type State = { invites?: InviteView[]; shared?: SharedLinkView; codes?: AccessCodeView[] };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/**
 * Who can get into a private or code-only event: personal invite links (PRIVATE + PERSONAL), the one shared
 * link (PRIVATE + SHARED) or access codes (CODE).
 */
export default function AccessPanel({
  eventId,
  slug,
  mode,
  initial,
}: {
  eventId: string;
  slug: string;
  mode: "PERSONAL" | "SHARED" | "CODE";
  initial: State;
}) {
  const [state, setState] = useState<State>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");

  async function send(payload: Record<string, unknown>) {
    setError("");
    setNote("");
    setBusy(true);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return null;
      }
      setState({ invites: data.invites, shared: data.shared, codes: data.codes });
      return data;
    } catch {
      setError("Couldn't reach Look4Event. Check your connection and try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, key = text) {
    await navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(""), 1500);
  }
  const full = (path: string) => `${window.location.origin}${path}`;

  const messages = (
    <>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {note && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{note}</p>}
    </>
  );

  if (mode === "SHARED") return <SharedLink link={state.shared ?? null} busy={busy} send={send} copy={(p) => copy(full(p), "shared")} copied={copied === "shared"} messages={messages} />;
  if (mode === "CODE")
    return (
      <AccessCodes
        codes={state.codes ?? []}
        busy={busy}
        send={send}
        copy={copy}
        copied={copied}
        eventLink={(code) => full(`/events/${slug}${code ? `?code=${encodeURIComponent(code)}` : ""}`)}
        messages={messages}
      />
    );
  return <PersonalInvites invites={state.invites ?? []} busy={busy} send={send} setNote={setNote} copy={(i) => copy(full(i.link), i.id)} copied={copied} messages={messages} />;
}

type Send = (payload: Record<string, unknown>) => Promise<Record<string, unknown> | null>;

function PersonalInvites({
  invites,
  busy,
  send,
  setNote,
  copy,
  copied,
  messages,
}: {
  invites: InviteView[];
  busy: boolean;
  send: Send;
  setNote: (s: string) => void;
  copy: (i: InviteView) => void;
  copied: string;
  messages: React.ReactNode;
}) {
  const [emails, setEmails] = useState("");
  const [email, setEmailNow] = useState(true);
  const [q, setQ] = useState("");
  const shown = q ? invites.filter((i) => i.email.includes(q.trim().toLowerCase())) : invites;
  const waiting = invites.filter((i) => i.status === "ACTIVE").length;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const data = await send({ kind: "invites", emails, send: email });
    if (!data) return;
    const added = Number(data.added ?? 0);
    const skipped = Number(data.skipped ?? 0);
    setEmails("");
    setNote(
      `${added ? `Added ${added} ${added === 1 ? "guest" : "guests"}${email ? " and emailed their invites" : ""}.` : "No new guests added."}` +
        (skipped ? ` ${skipped} ${skipped === 1 ? "was" : "were"} already invited or registered.` : ""),
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={add} className="card space-y-3 p-5">
        <label className="block text-sm font-semibold" htmlFor="invite-emails">
          Add guests
          <span className="block text-xs font-normal text-muted">Type or paste email addresses: one per line, or separated by commas.</span>
        </label>
        <textarea
          id="invite-emails"
          value={emails}
          onChange={(e) => setEmails(e.target.value)}
          rows={4}
          required
          placeholder={"ada@example.com\nbayo@example.com"}
          className="input font-mono text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={email} onChange={(e) => setEmailNow(e.target.checked)} />
          Email each guest their invite now
        </label>
        <button disabled={busy || !emails.trim()} className="btn-primary">
          <PlusIcon className="h-4 w-4" /> Add guests
        </button>
        <p className="text-xs text-muted">Each link lets one person register. Opening it doesn&apos;t use it up; registering does.</p>
      </form>
      {messages}
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">
            Invites <span className="font-normal text-muted">· {invites.length} total, {waiting} not used yet</span>
          </h2>
          {invites.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emails" className="input max-w-[14rem] py-1.5 text-sm" aria-label="Search invites" />}
        </div>
        {!invites.length ? (
          <p className="mt-2 text-sm text-muted">No invites yet. Add your guests&apos; emails above.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {shown.map((i) => (
              <li key={i.id} className="py-3 text-sm sm:flex sm:items-center sm:gap-3">
                <div className="min-w-0 sm:flex-1">
                  <p className="truncate font-semibold text-ink">{i.email}</p>
                  <p className="text-xs text-muted">
                    {i.status === "USED" ? "Registered" : i.sentAt ? `Invite emailed ${when(i.sentAt)}` : "Not emailed: copy the link and send it yourself"}
                  </p>
                </div>
                {i.status === "USED" ? (
                  <span className="mt-1.5 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 sm:mt-0">Registered</span>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-0">
                    <SmallButton onClick={() => copy(i)} disabled={busy}>
                      {copied === i.id ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />} Copy link
                    </SmallButton>
                    <SmallButton onClick={() => send({ kind: "invite", inviteId: i.id, action: "resend" })} disabled={busy}>
                      <SendIcon className="h-3.5 w-3.5" /> {i.sentAt ? "Resend" : "Email"}
                    </SmallButton>
                    <SmallButton
                      onClick={() => confirm(`Make a new link for ${i.email}? The old link stops working.`) && send({ kind: "invite", inviteId: i.id, action: "replace" })}
                      disabled={busy}
                    >
                      <RefreshIcon className="h-3.5 w-3.5" /> Replace
                    </SmallButton>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => confirm(`Cancel ${i.email}'s invite? Their link stops working.`) && send({ kind: "invite", inviteId: i.id, action: "cancel" })}
                      aria-label={`Cancel invite for ${i.email}`}
                      className="p-1 text-muted hover:text-red-600 disabled:opacity-50"
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SharedLink({
  link,
  busy,
  send,
  copy,
  copied,
  messages,
}: {
  link: SharedLinkView;
  busy: boolean;
  send: Send;
  copy: (path: string) => void;
  copied: boolean;
  messages: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
        Anyone with this link can see the event and register, including people it&apos;s forwarded to. If it gets out, replace it: the old link stops working and guests who registered keep their places.
      </p>
      {messages}
      <section className="card p-5">
        {!link ? (
          <>
            <p className="text-sm text-muted">You don&apos;t have a shared link yet.</p>
            <button type="button" disabled={busy} onClick={() => send({ kind: "shared", action: "create" })} className="btn-primary mt-3">
              <PlusIcon className="h-4 w-4" /> Make the shared link
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Shared link</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${link.on ? "bg-emerald-50 text-emerald-700" : "bg-sand text-muted"}`}>{link.on ? "On" : "Off"}</span>
            </div>
            <p className="mt-2 break-all rounded-xl bg-page px-3 py-2 font-mono text-xs text-ink ring-1 ring-line">{link.link}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => copy(link.link)} disabled={!link.on} className="btn-primary">
                {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />} {copied ? "Copied" : "Copy link"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => confirm("Make a new shared link? The current one stops working.") && send({ kind: "shared", action: "replace" })}
                className="btn-ghost"
              >
                <RefreshIcon className="h-4 w-4" /> Replace
              </button>
              <button type="button" disabled={busy} onClick={() => send({ kind: "shared", action: link.on ? "off" : "on" })} className="btn-ghost">
                {link.on ? "Switch off" : "Switch on"}
              </button>
            </div>
            {!link.on && <p className="mt-2 text-xs text-muted">Switched off: the link shows &ldquo;This event is not available&rdquo;.</p>}
          </>
        )}
      </section>
    </div>
  );
}

function AccessCodes({
  codes,
  busy,
  send,
  copy,
  copied,
  eventLink,
  messages,
}: {
  codes: AccessCodeView[];
  busy: boolean;
  send: Send;
  copy: (text: string, key?: string) => void;
  copied: string;
  eventLink: (code?: string) => string;
  messages: React.ReactNode;
}) {
  const [open, setOpen] = useState(codes.length === 0);
  const [code, setCode] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [endsAt, setEndsAt] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await send({
      kind: "code",
      code: code || null,
      maxUses: maxUses || null,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
    });
    if (ok) {
      setCode("");
      setMaxUses("");
      setEndsAt("");
      setOpen(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{codes.length ? `${codes.length} ${codes.length === 1 ? "code" : "codes"}` : "No codes yet."}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => copy(eventLink(), "page")} className="btn-ghost px-3">
              {copied === "page" ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />} Event link
            </button>
            {!open && (
              <button type="button" onClick={() => setOpen(true)} className="btn-primary px-4">
                <PlusIcon className="h-4 w-4" /> New code
              </button>
            )}
          </div>
        </div>
        {codes.length > 0 && (
          <ul className="mt-3 divide-y divide-line">
            {codes.map((c) => {
              const expired = c.endsAt !== null && new Date(c.endsAt).getTime() <= Date.now();
              const usedUp = c.maxUses !== null && c.used >= c.maxUses;
              const status = !c.active ? "Off" : expired ? "Expired" : usedUp ? "Used up" : "Active";
              return (
                <li key={c.id} className="py-3 text-sm sm:flex sm:items-center sm:gap-4">
                  <div className="min-w-0 sm:flex-1">
                    <button type="button" onClick={() => copy(c.code)} className="inline-flex items-center gap-1.5 font-mono font-bold text-ink hover:text-brand-600" aria-label={`Copy ${c.code}`}>
                      {c.code}
                      {copied === c.code ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5 text-muted" />}
                    </button>
                    <p className="text-xs text-muted">
                      {c.used.toLocaleString()}
                      {c.maxUses !== null && ` of ${c.maxUses.toLocaleString()}`} used
                      {c.endsAt && ` · ${expired ? "expired" : "until"} ${when(c.endsAt)}`}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 sm:mt-0">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-sand text-muted"}`}>{status}</span>
                    <SmallButton onClick={() => copy(eventLink(c.code), `link-${c.id}`)} disabled={busy}>
                      {copied === `link-${c.id}` ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />} Link with code
                    </SmallButton>
                    <SmallButton onClick={() => send({ kind: "code-active", codeId: c.id, active: !c.active })} disabled={busy}>
                      {c.active ? "Switch off" : "Switch on"}
                    </SmallButton>
                    {c.used === 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => confirm(`Delete ${c.code}?`) && send({ kind: "code-delete", codeId: c.id })}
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
              Code <span className="font-normal text-muted">(leave empty and we&apos;ll make one)</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                minLength={3}
                maxLength={20}
                placeholder="e.g. TEAM2027"
                className="input mt-1 font-mono uppercase"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                Uses <span className="font-normal text-muted">(optional)</span>
                <input type="number" inputMode="numeric" min={1} step={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="No limit" className="input mt-1" />
              </label>
              <label className="block text-sm font-semibold">
                Expires <span className="font-normal text-muted">(optional)</span>
                <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="input mt-1" />
              </label>
            </div>
            <div className="flex gap-2">
              <button disabled={busy} className="btn-primary">{busy ? "Saving…" : "Create code"}</button>
              {codes.length > 0 && (
                <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-muted">Codes aren&apos;t case-sensitive. A use counts only when someone registers.</p>
          </form>
        )}
      </section>
      {messages}
    </div>
  );
}

function SmallButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-line hover:bg-page disabled:opacity-50"
    >
      {children}
    </button>
  );
}
