import NetInfo from "@react-native-community/netinfo";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../lib/api";
import {
  checkOffline,
  loadGuestList,
  loadQueue,
  normaliseCode,
  rememberCheckin,
  saveGuestList,
  saveQueue,
} from "../lib/offline-scan";
import type { CheckinResult, GuestList } from "../lib/types";

/** Same code read again within this time is ignored (the camera sees it many times a second). */
const REPEAT_MS = 4000;
const SYNC_EVERY_MS = 120_000;
const SYNC_BATCH = 500;

/**
 * The door scanner's brain, mirroring the website's scanner (web/src/components/Scanner.tsx).
 * Online, every scan is checked with the server. Offline (or when the server is too slow), it decides
 * from the saved guest list and uploads the check-ins when the connection comes back.
 */
export function useDoorScanner(eventId: string) {
  const [online, setOnline] = useState(true);
  const [list, setList] = useState<GuestList | null>(null);
  const [queued, setQueued] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [last, setLast] = useState<CheckinResult | null>(null);
  const [seq, setSeq] = useState(0); // changes on every result, even a repeat of the same one
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<CheckinResult[]>([]);
  const busy = useRef(false);
  const syncing = useRef(false);
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  /** What the phone says about its connection. The "online" badge also drops when the server is unreachable. */
  const netRef = useRef(true);

  const markOnline = (value: boolean) => setOnline(value);

  // Restore what this phone saved last time.
  useEffect(() => {
    void loadGuestList(eventId).then(setList);
    void loadQueue(eventId).then((q) => setQueued(q.length));
  }, [eventId]);

  const download = useCallback(
    async (userAsked = false) => {
      setDownloading(true);
      try {
        const fresh = await api.guestList(eventId);
        await saveGuestList(fresh);
        setList(fresh);
        setListError(null);
        markOnline(true);
      } catch (err) {
        // Keep the old copy.
        if (err instanceof ApiError && err.isNetwork) markOnline(false);
        if (userAsked) setListError(errorMessage(err));
      } finally {
        setDownloading(false);
      }
    },
    [eventId],
  );

  const sync = useCallback(async () => {
    const pending = await loadQueue(eventId);
    if (!pending.length || syncing.current) return;
    syncing.current = true;
    try {
      const batch = pending.slice(0, SYNC_BATCH);
      const { results } = await api.syncCheckins(eventId, batch);
      const rest = (await loadQueue(eventId)).slice(batch.length);
      await saveQueue(eventId, rest);
      setQueued(rest.length);
      // Anything not accepted: another door let it in first, or it was refunded meanwhile.
      const problems = results.filter((r) => r.result !== "VALID");
      if (problems.length) setConflicts((c) => [...problems, ...c].slice(0, 20));
      markOnline(true);
    } catch (err) {
      if (err instanceof ApiError && err.isNetwork) markOnline(false);
    } finally {
      syncing.current = false;
    }
  }, [eventId]);

  const syncThenDownload = useCallback(async () => {
    await sync();
    await download();
  }, [sync, download]);

  // Follow the phone's connection; when it comes back, upload queued scans and refresh the list.
  useEffect(() => {
    let wasOnline: boolean | null = null;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const isOnline = Boolean(state.isConnected) && state.isInternetReachable !== false;
      netRef.current = isOnline;
      markOnline(isOnline);
      if (isOnline && wasOnline !== true) void syncThenDownload();
      wasOnline = isOnline;
    });
    const timer = setInterval(() => {
      if (netRef.current) void syncThenDownload();
    }, SYNC_EVERY_MS);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [syncThenDownload]);

  const show = (r: CheckinResult) => {
    setLast(r);
    setSeq((s) => s + 1);
    void Haptics.notificationAsync(
      r.result === "VALID"
        ? Haptics.NotificationFeedbackType.Success
        : r.result === "ALREADY_USED"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error,
    ).catch(() => undefined);
  };

  const decideOffline = async (code: string) => {
    markOnline(false);
    const r = await checkOffline(eventId, code);
    if (r) {
      show(r);
      setQueued((await loadQueue(eventId)).length);
    } else {
      setError("No connection, and no guest list saved on this phone. Connect once and tap “Download guest list”.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    }
  };

  /** Checks a scanned or typed code. `manual` skips the repeat filter. */
  const check = useCallback(
    async (raw: string, manual = false) => {
      const code = normaliseCode(raw);
      if (!code || busy.current) return;
      const now = Date.now();
      if (!manual && lastCode.current?.code === code && now - lastCode.current.at < REPEAT_MS) return;
      busy.current = true;
      lastCode.current = { code, at: now };
      setError(null);
      try {
        // Like the website, each scan tries the server whenever the phone has a connection.
        if (!netRef.current) {
          await decideOffline(code);
          return;
        }
        try {
          const r = await api.checkin(eventId, code);
          markOnline(true);
          show(r);
          if (r.result === "VALID") void rememberCheckin(eventId, code);
        } catch (err) {
          if (err instanceof ApiError && err.isNetwork) await decideOffline(code);
          else {
            setError(errorMessage(err));
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
          }
        }
      } finally {
        busy.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventId],
  );

  return {
    online,
    list,
    queued,
    downloading,
    listError,
    last,
    seq,
    error,
    conflicts,
    check,
    refresh: async () => {
      await sync();
      await download(true);
    },
    dismissConflicts: () => setConflicts([]),
  };
}
