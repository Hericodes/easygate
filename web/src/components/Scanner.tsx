"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertIcon, CheckIcon, DownloadIcon, RefreshIcon, ScanIcon, WifiOffIcon, XIcon } from "./icons";

type ResultKind = "VALID" | "ALREADY_USED" | "WRONG_EVENT" | "NOT_FOUND" | "VOID";
type Result = {
  result: ResultKind;
  code: string;
  holder?: string;
  ticketType?: string;
  checkedInAt?: string | null;
  reason?: string;
  offline?: boolean;
};

type Guest = { h: string; holder: string; type: string; checkedInAt: string | null; void: boolean };
type GuestList = { eventId: string; generatedAt: string; tickets: Guest[]; moved: string[] };
type Queued = { code: string; at: string };

const RESULTS: Record<ResultKind, { gradient: string; title: string; sub: string; Icon: (p: { className?: string }) => React.ReactElement }> = {
  VALID: { gradient: "from-emerald-500 to-teal-500", title: "Valid: let them in", sub: "Checked in", Icon: CheckIcon },
  ALREADY_USED: { gradient: "from-amber-400 to-orange-500", title: "Already used", sub: "This ticket was scanned before", Icon: AlertIcon },
  WRONG_EVENT: { gradient: "from-rose-500 to-red-600", title: "Wrong event", sub: "This ticket is for another event", Icon: XIcon },
  NOT_FOUND: { gradient: "from-rose-500 to-red-600", title: "Invalid ticket", sub: "No ticket has this code", Icon: XIcon },
  VOID: { gradient: "from-rose-500 to-red-600", title: "Not valid", sub: "This ticket was refunded or cancelled", Icon: XIcon },
};

const listKey = (id: string) => `l4e-guests:${id}`;
const queueKey = (id: string) => `l4e-queue:${id}`;
const seenKey = (id: string) => `l4e-seen:${id}`; // hashes this phone let in while offline

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: offline mode just won't persist */
  }
};

/** SHA-256 of the code, matching the server's guest list. Needs a secure page (https or localhost). */
async function hashCode(code: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code.trim().toUpperCase()));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The door scanner. Online, every scan is checked with the server. If the network drops, it keeps
 * working from the downloaded guest list and uploads the check-ins when the connection comes back.
 */
export default function Scanner({ eventId }: { eventId: string }) {
  const [last, setLast] = useState<Result | null>(null);
  const [seq, setSeq] = useState(0); // re-triggers the result animation for every scan
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [online, setOnline] = useState(true);
  const [list, setList] = useState<GuestList | null>(null);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [conflicts, setConflicts] = useState<Result[]>([]);
  const [canHash, setCanHash] = useState(true);
  const busy = useRef(false);
  const syncing = useRef(false);
  const lastCode = useRef<{ code: string; at: number } | null>(null);

  // Restore what this phone saved last time.
  useEffect(() => {
    setList(load<GuestList | null>(listKey(eventId), null));
    setQueue(load<Queued[]>(queueKey(eventId), []));
    setOnline(navigator.onLine);
    setCanHash(Boolean(globalThis.crypto?.subtle));
  }, [eventId]);

  const download = useCallback(async () => {
    setDownloading(true);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/guests`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const fresh: GuestList = await res.json();
      save(listKey(eventId), fresh);
      setList(fresh);
      setOnline(true);
    } catch {
      /* keep the old copy */
    } finally {
      setDownloading(false);
    }
  }, [eventId]);

  const sync = useCallback(async () => {
    const pending = load<Queued[]>(queueKey(eventId), []);
    if (!pending.length || syncing.current) return;
    syncing.current = true;
    try {
      const res = await fetch("/api/checkin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, scans: pending.slice(0, 500) }),
      });
      if (!res.ok) throw new Error();
      const body: { results: Result[] } = await res.json();
      const rest = load<Queued[]>(queueKey(eventId), []).slice(Math.min(500, pending.length));
      save(queueKey(eventId), rest);
      setQueue(rest);
      // Anything that wasn't accepted: another door let it in first, or it was refunded meanwhile.
      const problems = body.results.filter((r) => r.result !== "VALID");
      if (problems.length) setConflicts((c) => [...problems, ...c].slice(0, 20));
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      syncing.current = false;
    }
  }, [eventId]);

  // Go online/offline with the browser; when back online, upload queued scans and refresh the list.
  useEffect(() => {
    const up = () => {
      setOnline(true);
      void sync().then(download);
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    if (navigator.onLine) void sync().then(download);
    const timer = setInterval(() => {
      if (navigator.onLine) void sync().then(download);
    }, 120_000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      clearInterval(timer);
    };
  }, [sync, download]);

  /** Decides a scan from the downloaded list, and queues it for upload. */
  const checkOffline = useCallback(
    async (code: string): Promise<Result | null> => {
      const guests = load<GuestList | null>(listKey(eventId), null);
      if (!guests || !globalThis.crypto?.subtle) return null;
      const h = await hashCode(code);
      const seen = load<Record<string, string>>(seenKey(eventId), {});
      const t = guests.tickets.find((g) => g.h === h);
      if (!t) {
        return guests.moved.includes(h)
          ? { result: "VOID", code, reason: "This ticket was sent to someone else", offline: true }
          : { result: "NOT_FOUND", code, reason: "Not on the guest list downloaded at " + new Date(guests.generatedAt).toLocaleTimeString(), offline: true };
      }
      const info = { code, holder: t.holder, ticketType: t.type, offline: true };
      if (t.void) return { result: "VOID", ...info };
      if (t.checkedInAt || seen[h]) return { result: "ALREADY_USED", checkedInAt: t.checkedInAt ?? seen[h], ...info };
      const at = new Date().toISOString();
      save(seenKey(eventId), { ...seen, [h]: at });
      const q = [...load<Queued[]>(queueKey(eventId), []), { code, at }];
      save(queueKey(eventId), q);
      setQueue(q);
      return { result: "VALID", ...info };
    },
    [eventId],
  );

  /** After an online check-in, mark it in the saved list too, so it's known if the network drops. */
  const rememberOnline = useCallback(
    async (code: string) => {
      const guests = load<GuestList | null>(listKey(eventId), null);
      if (!guests || !globalThis.crypto?.subtle) return;
      const h = await hashCode(code);
      const seen = load<Record<string, string>>(seenKey(eventId), {});
      save(seenKey(eventId), { ...seen, [h]: new Date().toISOString() });
    },
    [eventId],
  );

  const show = (r: Result) => {
    setLast(r);
    setSeq((s) => s + 1);
    navigator.vibrate?.(r.result === "VALID" ? 80 : [80, 60, 80]);
  };

  const check = useCallback(
    async (code: string) => {
      // Ignore the same code being re-read by the camera for a few seconds.
      const now = Date.now();
      if (busy.current) return;
      if (lastCode.current?.code === code && now - lastCode.current.at < 4000) return;
      busy.current = true;
      lastCode.current = { code, at: now };
      setError("");
      try {
        if (!navigator.onLine) throw new TypeError("offline");
        const res = await fetch("/api/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, code }),
          signal: AbortSignal.timeout(6000),
        });
        const body = await res.json();
        if (!res.ok) setError(body.error);
        else {
          setOnline(true);
          show(body);
          if (body.result === "VALID") void rememberOnline(code);
        }
      } catch {
        // No network (or too slow): decide from the downloaded guest list.
        setOnline(false);
        const r = await checkOffline(code);
        if (r) show(r);
        else setError("No connection, and no guest list saved on this phone. Connect once and tap “Download guest list”.");
      } finally {
        busy.current = false;
      }
    },
    [eventId, checkOffline, rememberOnline],
  );

  useEffect(() => {
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    let cancelled = false;
    (async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (cancelled) return;
      scanner = new Html5Qrcode("eg-reader");
      try {
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (text) => check(text.trim().toUpperCase()),
          () => {},
        );
        if (!cancelled) setScanning(true);
      } catch {
        setCameraError("Camera unavailable. Allow camera access, or type ticket codes below.");
      }
    })();
    return () => {
      cancelled = true;
      if (scanner?.isScanning) scanner.stop().catch(() => {});
    };
  }, [check]);

  const r = last ? RESULTS[last.result] : null;
  const admitted = list ? list.tickets.filter((t) => t.checkedInAt).length : 0;

  return (
    <div className="space-y-4">
      {/* Connection and offline readiness */}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3.5 py-2.5 text-sm ${online ? "bg-paper ring-1 ring-line" : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"}`}>
        {online ? (
          <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Online
          </span>
        ) : (
          <span className="flex items-center gap-1.5 font-semibold">
            <WifiOffIcon className="h-4 w-4" /> Offline: scanning from the saved guest list
          </span>
        )}
        <span className="text-muted">
          {list
            ? `${list.tickets.filter((t) => !t.void).length.toLocaleString()} guests saved ${new Date(list.generatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${admitted ? ` · ${admitted} in` : ""}`
            : canHash
              ? "No guest list on this phone yet"
              : "Offline scanning needs the secure (https) site"}
        </span>
        {queue.length > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
            {queue.length} to upload
          </span>
        )}
        {canHash && (
          <button type="button" onClick={() => void sync().then(download)} disabled={downloading} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-600 disabled:opacity-50">
            {list ? <RefreshIcon className="h-3.5 w-3.5" /> : <DownloadIcon className="h-3.5 w-3.5" />}
            {downloading ? "Saving…" : list ? "Refresh" : "Download guest list"}
          </button>
        )}
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-ink">
        <div id="eg-reader" className="min-h-64" />
        {scanning && (
          <div
            aria-hidden
            className="animate-scan pointer-events-none absolute inset-x-8 h-0.5 rounded-full bg-accent shadow-[0_0_18px_4px_rgb(198_244_50/0.55)]"
          />
        )}
        {!scanning && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">
            <div>
              <ScanIcon className="mx-auto mb-3 h-10 w-10 text-muted" />
              {cameraError || "Starting camera…"}
            </div>
          </div>
        )}
      </div>

      {last && r && (
        <div key={seq} className={`animate-pop flex items-center gap-4 rounded-2xl bg-linear-to-br p-5 text-white shadow-lg ${r.gradient}`}>
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20">
            <r.Icon className="h-8 w-8" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-2xl font-bold leading-tight">{r.title}</p>
            <p className="text-sm text-white/90">{last.holder ? `${last.holder} · ${last.ticketType}` : (last.reason ?? r.sub)}</p>
            {last.holder && last.reason && <p className="text-xs text-white/85">{last.reason}</p>}
            {last.checkedInAt && (
              <p className="text-xs text-white/85">First scanned at {new Date(last.checkedInAt).toLocaleTimeString()}</p>
            )}
            <p className="mt-0.5 font-mono text-xs text-white/75">
              {last.code}
              {last.offline ? " · checked offline" : ""}
            </p>
          </div>
        </div>
      )}
      {error && <p className="animate-pop rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {conflicts.length > 0 && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="font-semibold">Offline scans the server didn&apos;t accept</p>
          <p className="text-xs">Usually another door let the same ticket in first. These people may have shared a ticket.</p>
          <ul className="mt-2 space-y-1 text-xs">
            {conflicts.map((c, i) => (
              <li key={`${c.code}-${i}`}>
                <span className="font-mono">{c.code}</span> · {c.holder ?? "Unknown"} · {RESULTS[c.result].title}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setConflicts([])} className="mt-2 text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) {
            lastCode.current = null;
            check(manual.trim().toUpperCase());
            setManual("");
          }
        }}
      >
        <input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          placeholder="L4E-XXXXXXXXXX"
          aria-label="Ticket code"
          className="input font-mono uppercase"
        />
        <button className="btn-primary">Check</button>
      </form>
      <p className="text-center text-xs text-muted">
        Bad network at the gate? Download the guest list before guests arrive; scanning keeps working offline and uploads later.
      </p>
    </div>
  );
}
