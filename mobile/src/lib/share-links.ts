import { loadJson, saveJson } from "./storage";

/**
 * An organizer's share link (/go/<code> on the website) opens the event with its code. Tickets bought within 7 days are
 * credited to the link, as the website does with a cookie (web/src/lib/tracking.ts).
 */
const KEY = "opened_share_links";
const KEEP_MS = 7 * 24 * 3600e3;

type Opened = Record<string, { code: string; at: number }>; // by event id

const recent = async (): Promise<Opened> => Object.fromEntries(Object.entries(await loadJson<Opened>(KEY, {})).filter(([, o]) => Date.now() - o.at < KEEP_MS));

export const rememberShareLink = async (eventId: string, code: string) => saveJson(KEY, { ...(await recent()), [eventId]: { code: code.slice(0, 40), at: Date.now() } });

export const shareLinkFor = async (eventId: string) => (await recent())[eventId]?.code;
