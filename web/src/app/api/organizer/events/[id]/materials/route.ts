import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { addMaterial, filesEnabled, maxMaterialBytes, organizerMaterials, removeMaterial, reorderMaterials, updateMaterial } from "@/lib/materials";

const item = z
  .object({
    kind: z.enum(["FILE", "LINK", "NOTE"]),
    title: z.string().trim().min(1, "Give it a title").max(120, "Keep the title under 120 characters"),
    note: z.string().trim().max(300, "Keep the note short (300 characters)").optional().nullable(),
    url: z.string().trim().max(1000).optional().nullable(),
    text: z.string().trim().max(5000, "Instructions can be up to 5,000 characters").optional().nullable(),
    filePath: z.string().max(400).optional().nullable(),
    fileName: z.string().max(200).optional().nullable(),
    release: z.enum(["NOW", "AT", "AFTER_END"]).default("NOW"),
    releaseAt: z.coerce.date().optional().nullable(),
  });

async function load(id: string) {
  const event = await loadManagedEvent(id, await getCurrentUser());
  if (event.access === "PUBLIC") throw new UserError("Guest materials are for private and code-only events");
  return event;
}

const reply = async (event: Awaited<ReturnType<typeof load>>) =>
  NextResponse.json(
    { items: await organizerMaterials(event), filesEnabled: filesEnabled(), maxBytes: maxMaterialBytes() },
    { headers: { "Cache-Control": "private, no-store" } },
  );

/** The event's guest materials, for its organizer (or an admin). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return reply(await load((await params).id));
  } catch (err) {
    return handleError(err);
  }
}

/** Add an item. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const event = await load((await params).id);
    await addMaterial(event.id, item.parse(await req.json()));
    return reply(event);
  } catch (err) {
    return handleError(err);
  }
}

/** Edit an item ({ id, ...item }); a new filePath replaces the file. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const event = await load((await params).id);
    const { id, ...data } = item.extend({ id: z.string().max(40) }).parse(await req.json());
    await updateMaterial(event.id, id, data);
    return reply(event);
  } catch (err) {
    return handleError(err);
  }
}

/** Put items in order: { order: [id, id, …] }. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const event = await load((await params).id);
    const { order } = z.object({ order: z.array(z.string().max(40)).max(100) }).parse(await req.json());
    await reorderMaterials(event.id, order);
    return reply(event);
  } catch (err) {
    return handleError(err);
  }
}

/** Remove an item (?itemId=); its file is deleted from storage. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const event = await load((await params).id);
    const itemId = new URL(req.url).searchParams.get("itemId") ?? "";
    await removeMaterial(event.id, itemId);
    return reply(event);
  } catch (err) {
    return handleError(err);
  }
}
