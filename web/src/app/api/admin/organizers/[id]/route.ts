import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { setOrganizerVerified } from "@/lib/organizer-verification";

const schema = z.object({ verified: z.boolean() });

/** An admin verifies an organizer (after checking who they are) or removes the verification. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getCurrentUser();
    if (!admin || !isAdmin(admin)) return jsonError("Admins only", 403);
    const { id } = await params;
    const { verified } = schema.parse(await req.json());
    const changed = await setOrganizerVerified(id, verified, admin);
    return NextResponse.json({ ok: true, changed });
  } catch (err) {
    return handleError(err);
  }
}
