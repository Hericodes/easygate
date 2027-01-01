import { api } from "./api";
import { hasEnded } from "./format";
import { cacheKeys, loadJson, saveJson } from "./storage";
import type { GuestEvent, Ticket } from "./types";

export type TicketStatus = "valid" | "used" | "ended" | "refunded";

export function ticketStatus(t: Pick<Ticket, "voidedAt" | "checkedInAt" | "event">): TicketStatus {
  if (t.voidedAt || t.event.cancelledAt) return "refunded";
  if (t.checkedInAt) return "used";
  if (hasEnded(t.event)) return "ended";
  return "valid";
}

export const STATUS_LABEL: Record<TicketStatus, { label: string; tone: "success" | "info" | "warning" | "danger" }> = {
  valid: { label: "Valid", tone: "success" },
  used: { label: "Used", tone: "info" },
  ended: { label: "Event ended", tone: "info" },
  refunded: { label: "Refunded", tone: "danger" },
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

const soonest = (tickets: Ticket[]) =>
  tickets.filter((t) => ticketStatus(t) === "valid").sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt))[0] ?? null;

/** The next ticket you can use: from the copy on this phone, so it opens at once (even offline), or from the website. */
export async function nextTicket() {
  const cached = await loadJson<Cached | null>(cacheKeys.tickets, null);
  const saved = cached ? soonest(cached.tickets) : null;
  if (saved) return saved;
  try {
    return soonest((await loadTickets()).tickets);
  } catch {
    return null;
  }
}

export async function cachedTicket(code: string) {
  const cached = await loadJson<Cached | null>(cacheKeys.tickets, null);
  return cached?.tickets.find((t) => t.code === code) ?? null;
}
