import { request } from "./api";
import type {
  AccessState,
  Attendees,
  Bank,
  Dashboard,
  DoorStaff,
  EventInput,
  EventOverview,
  EventToEdit,
  FeeTopUp,
  Guest,
  GuestEmails,
  GuestPreview,
  HostingFee,
  MaterialInput,
  Materials,
  PayoutAccount,
  PromoCode,
  ReviewStatus,
  TrackedLink,
} from "./organizer-types";
import { fileForm } from "./upload";

const at = (eventId: string, tool = "") => `/api/organizer/events/${encodeURIComponent(eventId)}${tool}`;
const post = (body: unknown) => ({ method: "POST" as const, body });

/** Typed helpers for the organizer's endpoints. */
export const organizerApi = {
  /** "Start hosting": makes you an organizer at once. */
  startHosting: (data: { orgName: string; phone: string; eventTypes: string; socialHandle?: string; message?: string }) =>
    request<{ application: { id: string } }>("/api/organizer-applications", post(data)),
  askToBeVerified: () => request<{ ok: true }>("/api/organizer/verification", post({})),
  dashboard: () => request<Dashboard>("/api/organizer/dashboard"),
  campuses: () => request<{ campuses: { code: string; name: string }[]; default: string }>("/api/campuses"),

  // One event
  event: (id: string) => request<EventOverview>(at(id, "/overview")),
  eventToEdit: (id: string) => request<EventToEdit>(at(id)),
  create: (data: EventInput) => request<{ event: { id: string; status: ReviewStatus } }>("/api/events", post(data)),
  update: (id: string, data: EventInput) => request<{ event: { id: string; status: ReviewStatus } }>(at(id), { method: "PATCH", body: data }),
  uploadFlyer: async (uri: string) => request<{ url: string }>("/api/uploads", { method: "POST", body: await fileForm(uri), timeoutMs: 90_000 }),
  cancel: (id: string, reason: string) => request<{ ok: true }>(at(id, "/cancel"), { ...post({ reason }), timeoutMs: 60_000 }),
  /** Starts a hosting-fee payment: the whole fee, or with `topUp` the difference an edit needs. */
  payFee: (id: string, topUp?: FeeTopUp) =>
    request<{ redirectUrl: string; reference: string }>(at(id, "/activate"), { ...post(topUp ? { topUp: { access: topUp.access, guests: topUp.guests } } : {}), timeoutMs: 45_000 }),
  fee: (reference: string) => request<{ fee: HostingFee }>(`/api/organizer/fees/${encodeURIComponent(reference)}`),

  // Its tools
  attendees: (id: string) => request<Attendees>(at(id, "/attendees")),
  links: (id: string) => request<{ links: TrackedLink[] }>(at(id, "/links")),
  addLink: (id: string, label: string) => request<{ link: TrackedLink }>(at(id, "/links"), post({ label })),
  deleteLink: (id: string, linkId: string) => request<{ ok: true }>(at(id, `/links?linkId=${encodeURIComponent(linkId)}`), { method: "DELETE" }),
  promoCodes: (id: string) => request<{ codes: PromoCode[] }>(at(id, "/promo-codes")),
  addPromoCode: (id: string, data: { code: string; kind: "percent" | "naira"; value: string; maxUses: string | null; endsAt: string | null; ticketTypeIds: string[] }) =>
    request<{ codes: PromoCode[] }>(at(id, "/promo-codes"), post(data)),
  switchPromoCode: (id: string, codeId: string, active: boolean) =>
    request<{ codes: PromoCode[] }>(at(id, "/promo-codes"), { method: "PATCH", body: { codeId, active } }),
  deletePromoCode: (id: string, codeId: string) =>
    request<{ codes: PromoCode[] }>(at(id, `/promo-codes?codeId=${encodeURIComponent(codeId)}`), { method: "DELETE" }),
  staff: (id: string) => request<{ staff: DoorStaff[] }>(at(id, "/staff")),
  addStaff: (id: string, email: string) => request<{ staff: DoorStaff }>(at(id, "/staff"), post({ email })),
  removeStaff: (id: string, userId: string) => request<{ ok: true }>(at(id, `/staff?userId=${encodeURIComponent(userId)}`), { method: "DELETE" }),

  // Private and code-only events
  guests: (id: string) => request<{ guests: Guest[] }>(at(id, "/registrations")),
  guestAction: (id: string, registrationId: string, action: "remove" | "resend") =>
    request<{ guests: Guest[] }>(at(id, "/registrations"), { ...post({ action, registrationId }), timeoutMs: 45_000 }),
  guestsCsv: (id: string) => at(id, "/registrations?format=csv"),
  guestEmails: (id: string) => request<GuestEmails>(at(id, "/emails")),
  retryGuestEmails: (id: string, emailId?: string) =>
    request<{ sent: number; retrying: number; failed: number; summary: GuestEmails }>(at(id, "/emails"), {
      ...post({ action: "retry", ...(emailId ? { id: emailId } : {}) }),
      timeoutMs: 60_000,
    }),
  emailGuestsAboutMaterials: (id: string) =>
    request<{ guests: number; sent: number; retrying: number; failed: number; summary: GuestEmails }>(at(id, "/emails"), { ...post({ action: "materials" }), timeoutMs: 60_000 }),
  access: (id: string) => request<AccessState>(at(id, "/access")),
  changeAccess: (id: string, change: Record<string, unknown>) => request<AccessState>(at(id, "/access"), { ...post(change), timeoutMs: 60_000 }),
  materials: (id: string) => request<Materials>(at(id, "/materials")),
  addMaterial: (id: string, data: MaterialInput) => request<Materials>(at(id, "/materials"), { ...post(data), timeoutMs: 45_000 }),
  editMaterial: (id: string, itemId: string, data: MaterialInput) =>
    request<Materials>(at(id, "/materials"), { method: "PATCH", body: { id: itemId, ...data }, timeoutMs: 45_000 }),
  orderMaterials: (id: string, order: string[]) => request<Materials>(at(id, "/materials"), { method: "PUT", body: { order } }),
  deleteMaterial: (id: string, itemId: string) => request<Materials>(at(id, `/materials?itemId=${encodeURIComponent(itemId)}`), { method: "DELETE" }),
  /** A link to a material's file that works for a few minutes, in any app. */
  materialFile: (id: string, itemId: string) => request<{ url: string }>(at(id, `/materials/${encodeURIComponent(itemId)}/file?as=json`)),
  /** Permission to upload one file straight to storage. */
  materialUploadToken: (id: string, pathname: string) =>
    request<{ clientToken: string }>(at(id, "/materials/upload"), post({ type: "blob.generate-client-token", payload: { pathname, clientPayload: null, multipart: false } })),
  guestPreview: (id: string) => request<GuestPreview>(at(id, "/guest-preview")),

  // Bank account
  banks: () => request<{ banks: Bank[] }>("/api/banks"),
  payoutAccount: () => request<{ account: PayoutAccount | null }>("/api/organizer/payout-account"),
  /** The name on an account, from the bank. */
  accountName: (bankCode: string, accountNumber: string) =>
    request<{ accountName: string }>("/api/organizer/payout-account", { method: "PUT", body: { bankCode, accountNumber, lookupOnly: true }, timeoutMs: 30_000 }),
  savePayoutAccount: (bankCode: string, accountNumber: string, pin: string) =>
    request<{ account: PayoutAccount }>("/api/organizer/payout-account", { method: "PUT", body: { bankCode, accountNumber, pin }, timeoutMs: 30_000 }),
};
