import { z } from "zod";
import { CATEGORIES } from "./format";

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
  venue: z.string().trim().min(2, "Enter the venue").max(200),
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
});

export type EventInput = z.infer<typeof eventInput>;

export const toKobo = (naira: number) => Math.round(naira * 100);
