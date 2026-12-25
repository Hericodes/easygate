import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { normalizeCode, PROMO_CODE_PATTERN, PROMO_MAX_PERCENT, promoCodesWithUsage } from "@/lib/promo";

const MAX_CODES = 30;

/** An event's promo codes, with how many tickets each has given a discount on. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    return NextResponse.json({ codes: await promoCodesWithUsage(id) });
  } catch (err) {
    return handleError(err);
  }
}

const createSchema = z
  .object({
    code: z
      .string()
      .transform(normalizeCode)
      .refine((c) => PROMO_CODE_PATTERN.test(c), "Use 3 to 20 letters, numbers or dashes, e.g. EARLYBIRD"),
    kind: z.enum(["percent", "naira"]),
    value: z.coerce.number().positive("Enter how much off"),
    maxUses: z.coerce.number().int().min(1, "Allow at least 1 use").max(100_000).nullish(),
    endsAt: z.coerce.date().nullish(),
    ticketTypeIds: z.array(z.string()).max(10).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "percent" && (!Number.isInteger(v.value) || v.value < 1 || v.value > PROMO_MAX_PERCENT)) {
      ctx.addIssue({ code: "custom", path: ["value"], message: `Percent off must be a whole number from 1 to ${PROMO_MAX_PERCENT}` });
    }
    if (v.kind === "naira" && (!Number.isInteger(v.value) || v.value > 10_000_000)) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Enter a whole naira amount" });
    }
    if (v.endsAt && v.endsAt.getTime() <= Date.now()) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "The end date has already passed" });
  });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const event = await loadManagedEvent(id, await getCurrentUser());
    if (event.cancelledAt) return jsonError("This event is cancelled");
    const input = createSchema.parse(await req.json());
    const paid = event.ticketTypes.filter((t) => t.priceKobo > 0);
    if (!paid.length) return jsonError("Promo codes are for paid tickets, and this event's tickets are all free");
    const ticketTypeIds = [...new Set(input.ticketTypeIds)];
    if (ticketTypeIds.some((t) => !paid.some((p) => p.id === t))) return jsonError("Choose this event's paid ticket types");
    if ((await prisma.promoCode.count({ where: { eventId: id } })) >= MAX_CODES) return jsonError(`Up to ${MAX_CODES} promo codes per event`);
    try {
      await prisma.promoCode.create({
        data: {
          eventId: id,
          code: input.code,
          percentOff: input.kind === "percent" ? input.value : null,
          amountOffKobo: input.kind === "naira" ? input.value * 100 : null,
          maxUses: input.maxUses ?? null,
          endsAt: input.endsAt ?? null,
          // Every paid type chosen is the same as "all": stored empty, so new ticket types are included too.
          ticketTypeIds: ticketTypeIds.length === paid.length ? [] : ticketTypeIds,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return jsonError(`This event already has a code called ${input.code}`);
      throw err;
    }
    return NextResponse.json({ codes: await promoCodesWithUsage(id) });
  } catch (err) {
    return handleError(err);
  }
}

/** Pause or turn a code back on: { codeId, active }. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const { codeId, active } = z.object({ codeId: z.string().min(1), active: z.boolean() }).parse(await req.json());
    const changed = await prisma.promoCode.updateMany({ where: { id: codeId, eventId: id }, data: { active } });
    if (!changed.count) return jsonError("Promo code not found", 404);
    return NextResponse.json({ codes: await promoCodesWithUsage(id) });
  } catch (err) {
    return handleError(err);
  }
}

/** ?codeId=… Only a code nobody has ordered with; a used one is paused instead, so orders keep their record. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await loadManagedEvent(id, await getCurrentUser());
    const codeId = new URL(req.url).searchParams.get("codeId");
    if (!codeId) return jsonError("Say which code to delete");
    if (await prisma.order.count({ where: { promoCodeId: codeId, eventId: id } })) {
      return jsonError("People have ordered with this code, so it can't be deleted. Pause it instead.", 409);
    }
    await prisma.promoCode.deleteMany({ where: { id: codeId, eventId: id } });
    return NextResponse.json({ codes: await promoCodesWithUsage(id) });
  } catch (err) {
    return handleError(err);
  }
}
