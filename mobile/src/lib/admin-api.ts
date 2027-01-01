import type {
  AdminActivity,
  AdminEvents,
  AdminOrders,
  AdminOrganizers,
  AdminOverview,
  AdminPayouts,
  AdminSupport,
  AdminUsers,
  EmailCheck,
} from "./admin-types";
import { request } from "./api";
import type { Role } from "./types";

const at = (path: string, id?: string) => `/api/admin/${path}${id ? `/${encodeURIComponent(id)}` : ""}`;
const post = (body: unknown) => ({ method: "POST" as const, body });
/** Refunds and cancellations talk to the payment hub, which can take a while. */
const SLOW = { timeoutMs: 60_000 };

const list = <T>(path: string, filter: Record<string, string>) => {
  const query = Object.entries(filter)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return request<T>(query ? `${at(path)}?${query}` : at(path));
};

/** Typed helpers for the admin endpoints. */
export const adminApi = {
  overview: () => request<AdminOverview>(at("overview")),
  testEmail: () => request<EmailCheck>(at("test-email"), post({})),
  /** Super admins: every payment, for Avenz Lab's payment hub (see shareCsv). */
  paymentsCsv: at("exports/avenz-payments"),

  events: (tab: string, q: string) => list<AdminEvents>("events", { status: tab, q }),
  reviewEvent: (id: string, action: "APPROVE" | "REJECT", note?: string) => request<{ ok: true }>(at("events", id), post({ action, note: note || undefined })),

  organizers: () => request<AdminOrganizers>(at("organizers")),
  verifyOrganizer: (id: string, verified: boolean) => request<unknown>(at("organizers", id), post({ verified })),
  reviewApplication: (id: string, action: "APPROVE" | "REJECT", note?: string) => request<unknown>(at("applications", id), post({ action, note: note || undefined })),

  users: (tab: string, q: string) => list<AdminUsers>("users", { role: tab, q }),
  setRole: (id: string, role: Role) => request<unknown>(at("users", id), post({ role })),

  orders: (tab: string, q: string) => list<AdminOrders>("orders", { status: tab, q }),
  refund: (id: string, reason: string) => request<unknown>(`${at("orders", id)}/refund`, { ...post({ reason }), ...SLOW }),
  answerRefundRequest: (id: string, approve: boolean, note?: string) => request<unknown>(`${at("orders", id)}/refund-request`, { ...post({ approve, note }), ...SLOW }),

  payouts: () => request<AdminPayouts>(at("payouts")),
  settlePayout: (id: string, decision: { action: "paid"; reference: string } | { action: "decline" | "reversed"; reason: string }) =>
    request<{ ok: true }>(at("payouts", id), { method: "PATCH", body: decision }),
  recordPayout: (data: { organizerId: string; amountNaira: number; reference?: string; note?: string }) => request<unknown>(at("payouts"), post(data)),

  support: (tab: string) => list<AdminSupport>("support", { status: tab }),
  setHelpStatus: (id: string, status: "OPEN" | "CLOSED") => request<unknown>(at("support", id), post({ status })),

  activity: (tab: string, q: string) => list<AdminActivity>("activity", { kind: tab, q }),
};
