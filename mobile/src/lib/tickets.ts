import { api } from "./api";
import { hasEnded } from "./format";
import { cacheKeys, loadJson, saveJson } from "./storage";
import type { GuestEvent, Ticket } from "./types";

export type TicketStatus = "valid" | "used" | "ended" | "refunded";

export function ticketStatus(t: Ticket): TicketStatus {
  if (t.voidedAt) return "refunded";
  if (t.checkedInAt) return "used";
  // /api/tickets doesn't include the end time, so an event counts as over 6 hours after it starts.
  if (hasEnded({ startsAt: t.event.startsAt })) return "ended";
  return "valid";
}

export const STATUS_LABEL: Record<TicketStatus, { label: string; tone: "success" | "info" | "warning" | "danger" }> = {
  valid: { label: "Valid", tone: "success" },
  used: { label: "Used", tone: "info" },
  ended: { label: "Event ended", tone: "info" },
  refunded: { label: "Refunded or cancelled", tone: "danger" },
};

type Cached = { tickets: Ticket[]; guestEvents?: GuestEvent[]; savedAt: string };

/**
 * Fetches your tickets and keeps a copy on the phone, so they still open at the gate with no signal.
 * When offline, returns the saved copy with `offline: true`.
 */
export async function loadTickets(): Promise<{ tickets: Ticket[]; guestEvents: GuestEvent[]; offline: boolean; savedAt: string | null }> {
  try {
    const { tickets, guestEvents = [] } = await api.tickets();
    const savedAt = new Date().toISOString();
    await saveJson(cacheKeys.tickets, { tickets, guestEvents, savedAt } satisfies Cached);
    return { tickets, guestEvents, offline: false, savedAt };
  } catch (err) {
    const cached = await loadJson<Cached | null>(cacheKeys.tickets, null);
    if (cached) return { tickets: cached.tickets, guestEvents: cached.guestEvents ?? [], offline: true, savedAt: cached.savedAt };
    throw err;
  }
}

export async function cachedTicket(code: string) {
  const cached = await loadJson<Cached | null>(cacheKeys.tickets, null);
  return cached?.tickets.find((t) => t.code === code) ?? null;
}
