import { z } from "zod";
import { CATEGORIES, money } from "./format";
import { MIN_PAYMENT_KOBO } from "./promo";

/** What organizers send to create or edit an event (POST /api/events, PATCH /api/organizer/events/:id). */
export const ticketTypeInput = z.object({
  /** Existing ticket type when editing; leave out for a new one. */
  id: z.string().optional(),
  name: z.string().trim().min(1, "Name each ticket type").max(60),
  priceNaira: z.coerce.number().min(0, "Price can't be negative").max(10_000_000, "That price is too high"),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(100_000),
});

export const eventInput = z.object({
  title: z.string().trim().min(3, "Title is too short").max(120),
  description: z.string().trim().min(10, "Add a short description").max(5000),
  category: z.enum(CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  campus: z.string().optional(),
  // Required for public events. Private and code-only events are online, so theirs is always "Online".
  venue: z.string().trim().max(200).optional().default(""),
  startsAt: z.coerce.date(),
  // Required: lists, ticket sales and payouts all go by when the event ends.
  endsAt: z.preprocess(
    (v) => (v === null || v === "" ? undefined : v),
    z.coerce.date({ required_error: "Choose when the event ends", invalid_type_error: "Choose when the event ends" }),
  ),
  // A flyer uploaded first with POST /api/uploads.
  imageUrl: z.string().trim().max(500).optional().or(z.literal("")).nullable(),
  maxPerUser: z.coerce.number().int().min(1, "Allow at least 1 ticket per person").max(50).optional(),
  ticketTypes: z.array(ticketTypeInput).min(1, "Add at least one ticket type").max(10, "Up to 10 ticket types"),
  // Who can see the event and register (lib/guests.ts). Leave out for a public event.
  access: z.enum(["PUBLIC", "CODE", "PRIVATE"]).optional().default("PUBLIC"),
  linkMode: z.enum(["PERSONAL", "SHARED"]).optional().nullable(),
  // Private and code-only events: the online meeting link, shown only to registered guests. Can be added later.
  meetingUrl: z
    .string()
    .trim()
    .max(500, "That meeting link is too long")
    .refine((v) => v === "" || /^https:\/\/[^\s]+\.[^\s]+$/i.test(v), "Paste the full meeting link, starting with https://")
    .optional()
    .nullable(),
  guestsNeedAccount: z.boolean().optional(),
  registrationClosesAt: z.preprocess((v) => (v === null || v === "" ? null : v), z.coerce.date().nullable().optional()),
}).superRefine((d, ctx) => {
  if (d.access === "PUBLIC" && d.venue.length < 2) ctx.addIssue({ code: "custom", path: ["venue"], message: "Enter the venue" });
  // Private and code-only events: every place is free, or every place is paid.
  if (d.access !== "PUBLIC" && d.ticketTypes.some((t) => t.priceNaira > 0)) {
    if (d.ticketTypes.some((t) => t.priceNaira === 0)) {
      ctx.addIssue({ code: "custom", path: ["ticketTypes"], message: "Make every place free, or give every place a price" });
    } else if (d.ticketTypes.some((t) => toKobo(t.priceNaira) < MIN_PAYMENT_KOBO)) {
      ctx.addIssue({ code: "custom", path: ["ticketTypes"], message: `The lowest price is ${money(MIN_PAYMENT_KOBO)}. Use 0 for free.` });
    }
  }
  if (d.registrationClosesAt && d.endsAt && d.registrationClosesAt > d.endsAt) {
    ctx.addIssue({ code: "custom", path: ["registrationClosesAt"], message: "Registration has to close before the event ends" });
  }
});

type ParsedEventInput = z.infer<typeof eventInput>;
/** A parsed event. Code that builds one itself may leave out access (public) and, for online events, venue. */
export type EventInput = Omit<ParsedEventInput, "access" | "venue"> & Partial<Pick<ParsedEventInput, "access" | "venue">>;

export const toKobo = (naira: number) => Math.round(naira * 100);
