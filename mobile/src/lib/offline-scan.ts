import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadJson, saveJson } from "./storage";
import type { CheckinResult, GuestList } from "./types";

/**
 * Offline door scanning, the same way the website's scanner works (web/src/components/Scanner.tsx):
 * the guest list holds SHA-256 hashes of ticket codes, scans are decided against it on the phone,
 * queued, and uploaded to /api/checkin/sync when the connection comes back.
 */

export type QueuedScan = { code: string; at: string };

const listKey = (eventId: string) => `l4e_scan_guests:${eventId}`;
const queueKey = (eventId: string) => `l4e_scan_queue:${eventId}`;
/** Hashes this phone let in (online or offline), so a second scan here says "already used". */
const seenKey = (eventId: string) => `l4e_scan_seen:${eventId}`;

/** Trims and upper-cases, as the server does (web/src/lib/checkin.ts). */
export const normaliseCode = (code: string) => code.trim().toUpperCase();

/** SHA-256 hex of the normalised code, matching the server's guest list. */
export const hashCode = (code: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normaliseCode(code), {
    encoding: Crypto.CryptoEncoding.HEX,
  });

export const loadGuestList = (eventId: string) => loadJson<GuestList | null>(listKey(eventId), null);
export const saveGuestList = (list: GuestList) => saveJson(listKey(list.eventId), list);

export const loadQueue = (eventId: string) => loadJson<QueuedScan[]>(queueKey(eventId), []);
export const saveQueue = (eventId: string, queue: QueuedScan[]) => saveJson(queueKey(eventId), queue);

/** Remembers a ticket this phone let in while online, so it's known if the network drops. */
export async function rememberCheckin(eventId: string, code: string) {
  const h = await hashCode(code);
  const seen = await loadJson<Record<string, string>>(seenKey(eventId), {});
  await saveJson(seenKey(eventId), { ...seen, [h]: new Date().toISOString() });
}

/**
 * Decides a scan from the saved guest list and queues it for upload.
 * Returns null when there's no guest list on this phone.
 */
export async function checkOffline(eventId: string, rawCode: string): Promise<CheckinResult | null> {
  const code = normaliseCode(rawCode);
  const guests = await loadGuestList(eventId);
  if (!guests) return null;
  const h = await hashCode(code);
  const seen = await loadJson<Record<string, string>>(seenKey(eventId), {});
  const t = guests.tickets.find((g) => g.h === h);
  if (!t) {
    return guests.moved.includes(h)
      ? { result: "VOID", code, reason: "This ticket was sent to someone else", offline: true }
      : { result: "NOT_FOUND", code, reason: "Not on the guest list saved on this phone", offline: true };
  }
  const info = { code, holder: t.holder, ticketType: t.type, offline: true };
  if (t.void) return { result: "VOID", ...info, reason: "This ticket was refunded or cancelled" };
  if (t.checkedInAt || seen[h]) return { result: "ALREADY_USED", checkedInAt: t.checkedInAt ?? seen[h], ...info };

  const at = new Date().toISOString();
  await saveJson(seenKey(eventId), { ...seen, [h]: at });
  await saveQueue(eventId, [...(await loadQueue(eventId)), { code, at }]);
  return { result: "VALID", ...info };
}

/** Check-ins made offline on this phone that haven't been uploaded yet, across all events. */
export async function pendingScanCount() {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("l4e_scan_queue:"));
    let n = 0;
    for (const k of keys) n += (await loadJson<QueuedScan[]>(k, [])).length;
    return n;
  } catch {
    return 0;
  }
}
