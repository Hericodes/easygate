import { API_URL } from "./config";
import type {
  AccountResponse,
  AppNotification,
  Earnings,
  AccountUpdate,
  AuthUser,
  CheckinResult,
  CreateOrderResponse,
  OrderQuote,
  EventDetail,
  EventsPage,
  GuestList,
  OrderHistory,
  OrderStatusResponse,
  SavedResponse,
  ScanEvent,
  GuestEvent,
  Ticket,
  User,
} from "./types";

/** An error the API sent back ({ error: "…" }), or a network failure (status 0). */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
  get isNetwork() {
    return this.status === 0;
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Called by the auth context whenever the stored token changes. */
export function setApiToken(value: string | null) {
  token = value;
}

/** Called when a request made with a token comes back 401: the session has ended. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; timeoutMs?: number };

export async function request<T>(path: string, { method = "GET", body, timeoutMs = 20000 }: Options = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const sentToken = token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError("Can't reach Look4Event. Check your internet connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Not JSON (e.g. a server error page).
  }
  if (!res.ok) {
    if (res.status === 401 && sentToken) onUnauthorized?.();
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : "Something went wrong. Please try again.";
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : "Something went wrong. Please try again.";

/** Typed helpers, one per endpoint the app uses. */
export const api = {
  // Accounts
  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>("/api/auth/login", { method: "POST", body: { email, password } }),
  signup: (name: string, email: string, password: string) =>
    request<{ token: string; user: AuthUser }>("/api/auth/signup", { method: "POST", body: { name, email, password } }),
  /** Swaps the one-time code from "Continue with Google" for a login token. */
  googleLogin: (code: string, verifier: string) =>
    request<{ token: string }>("/api/auth/google/app", { method: "POST", body: { code, verifier } }),
  me: () => request<{ user: User | null }>("/api/auth/me"),
  forgotPassword: (email: string) => request<{ ok: true }>("/api/auth/forgot-password", { method: "POST", body: { email } }),
  resendVerification: () =>
    request<{ ok: true; alreadyVerified?: boolean }>("/api/auth/verify-email", { method: "POST" }),
  updateAccount: (data: AccountUpdate) => request<AccountResponse>("/api/account", { method: "PATCH", body: data }),
  changePassword: (currentPassword: string | undefined, newPassword: string) =>
    request<{ ok: true; token: string }>("/api/account/password", {
      method: "POST",
      body: { currentPassword: currentPassword || undefined, newPassword },
    }),

  // Events
  events: (params: { q?: string; category?: string; cursor?: string | null }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.category) qs.set("category", params.category);
    if (params.cursor) qs.set("cursor", params.cursor);
    const s = qs.toString();
    return request<EventsPage>(`/api/events${s ? `?${s}` : ""}`);
  },
  event: (slug: string) => request<{ event: EventDetail }>(`/api/events/${encodeURIComponent(slug)}`),
  saveEvent: (slug: string, save: boolean) =>
    request<{ saved: boolean }>(`/api/events/${encodeURIComponent(slug)}/save`, { method: save ? "POST" : "DELETE" }),
  follow: (organizerId: string, follow: boolean) =>
    request<{ following: boolean; followers: number }>(`/api/organizers/${encodeURIComponent(organizerId)}/follow`, {
      method: follow ? "POST" : "DELETE",
    }),
  saved: () => request<SavedResponse>("/api/saved"),

  // Buying and tickets
  createOrder: (ticketTypeId: string, quantity: number, promoCode?: string) =>
    request<CreateOrderResponse>("/api/orders", { method: "POST", body: { ticketTypeId, quantity, ...(promoCode ? { promoCode } : {}) } }),
  quoteOrder: (ticketTypeId: string, quantity: number, promoCode: string) =>
    request<OrderQuote>("/api/orders/quote", { method: "POST", body: { ticketTypeId, quantity, promoCode } }),
  order: (reference: string) => request<OrderStatusResponse>(`/api/orders/${encodeURIComponent(reference)}`),
  orders: () => request<OrderHistory>("/api/orders"),
  tickets: () => request<{ tickets: Ticket[]; guestEvents?: GuestEvent[] }>("/api/tickets"),
  transferTicket: (code: string, email: string) =>
    request<{ to: string }>(`/api/tickets/${encodeURIComponent(code)}/transfer`, { method: "POST", body: { email } }),

  // Notifications and organizer earnings
  notifications: () => request<{ notifications: AppNotification[] }>("/api/notifications"),
  earnings: () => request<Earnings>("/api/organizer/withdrawals"),
  withdraw: (amountNaira: number, pin: string) =>
    request<{ payout: { id: string } }>("/api/organizer/withdrawals", { method: "POST", body: { amountNaira, pin } }),
  savePin: (pin: string, proof: { password?: string; currentPin?: string; code?: string }) =>
    request<{ ok: true }>("/api/organizer/pin", { method: "PUT", body: { pin, ...proof } }),
  sendPinResetCode: () => request<{ sentTo: string }>("/api/organizer/pin/reset-code", { method: "POST" }),

  // Door scanning
  scanEvents: () => request<{ events: ScanEvent[] }>("/api/scan/events"),
  guestList: (eventId: string) => request<GuestList>(`/api/organizer/events/${encodeURIComponent(eventId)}/guests`),
  checkin: (eventId: string, code: string) =>
    request<CheckinResult>("/api/checkin", { method: "POST", body: { eventId, code }, timeoutMs: 6000 }),
  syncCheckins: (eventId: string, scans: { code: string; at: string }[]) =>
    request<{ results: CheckinResult[] }>("/api/checkin/sync", { method: "POST", body: { eventId, scans } }),
};
