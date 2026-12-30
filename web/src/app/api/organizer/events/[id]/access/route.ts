import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, UserError } from "@/lib/api";
import { loadManagedEvent } from "@/lib/event-manage";
import { enforce } from "@/lib/rate-limit";
import { hasEnded } from "@/lib/format";
import {
  addInvites,
  changeInvite,
  changeSharedLink,
  createAccessCode,
  deleteAccessCode,
  listAccessCodes,
  listInvites,
  parseEmails,
  setAccessCodeActive,
  sharedLink,
} from "@/lib/event-access";

const body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("invites"), emails: z.string().max(40_000), send: z.boolean() }),
  z.object({ kind: z.literal("invite"), inviteId: z.string().max(40), action: z.enum(["resend", "replace", "cancel"]) }),
  z.object({ kind: z.literal("shared"), action: z.enum(["create", "replace", "off", "on"]) }),
  z.object({
    kind: z.literal("code"),
    code: z.string().max(40).optional().nullable(),
    maxUses: z.coerce.number().int().min(1, "Uses must be at least 1").max(100_000).optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
  }),
  z.object({ kind: z.literal("code-active"), codeId: z.string().max(40), active: z.boolean() }),
  z.object({ kind: z.literal("code-delete"), codeId: z.string().max(40) }),
]);

async function load(id: string) {
  const event = await loadManagedEvent(id, await getCurrentUser());
  if (event.access === "PUBLIC") throw new UserError("This is a public event; it doesn't use invite links or access codes", 400);
  return event;
}

async function state(event: { id: string; access: string; linkMode: string | null }) {
  if (event.access === "CODE") return { codes: await listAccessCodes(event.id) };
  return event.linkMode === "SHARED" ? { shared: await sharedLink(event.id) } : { invites: await listInvites(event.id) };
}

/** A private event's invite links (personal or the shared link) or a code-only event's access codes. Organizer or admin. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const event = await load(id);
    return NextResponse.json(await state(event), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const event = await load(id);
    if (event.cancelledAt || hasEnded(event)) throw new UserError(`This event is ${event.cancelledAt ? "cancelled" : "over"}`);
    const data = body.parse(await req.json());
    const isCodeAction = data.kind.startsWith("code");
    if (isCodeAction !== (event.access === "CODE")) throw new UserError("That doesn't apply to this event");
    if (data.kind === "invites" || data.kind === "invite") {
      if (event.linkMode !== "PERSONAL") throw new UserError("This event uses one shared link");
    }
    if (data.kind === "shared" && event.linkMode !== "SHARED") throw new UserError("This event uses personal invite links");

    let summary: Record<string, unknown> = {};
    switch (data.kind) {
      case "invites": {
        // Inviting sends email, so it's limited per organizer.
        if (data.send) await enforce(`invite-send:${user!.id}`, 30, 3600, "You've sent a lot of invites. Wait a while, then send the rest.");
        summary = await addInvites(id, parseEmails(data.emails), data.send);
        break;
      }
      case "invite":
        if (data.action === "resend") await enforce(`invite-resend:${user!.id}`, 60, 3600, "Too many resends. Try again later.");
        await changeInvite(id, data.inviteId, data.action);
        break;
      case "shared":
        await changeSharedLink(id, data.action);
        break;
      case "code":
        await createAccessCode(id, { code: data.code, maxUses: data.maxUses, endsAt: data.endsAt });
        break;
      case "code-active":
        await setAccessCodeActive(id, data.codeId, data.active);
        break;
      case "code-delete":
        await deleteAccessCode(id, data.codeId);
        break;
    }
    return NextResponse.json({ ...(await state(event)), ...summary });
  } catch (err) {
    return handleError(err);
  }
}
