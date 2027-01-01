import { NextResponse } from "next/server";
import { z } from "zod";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { deleteAccount, deletionCheck } from "@/lib/delete-account";

const schema = z.object({ password: z.string().max(200).optional(), code: z.string().max(20).optional() });

/** What has to happen before this account can be deleted, what would be lost, and how to confirm. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    return NextResponse.json(await deletionCheck(user.id));
  } catch (err) {
    return handleError(err);
  }
}

/** Deletes the signed-in account for good, with its password (or, without one, the emailed code). */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    await deleteAccount(user.id, schema.parse(await req.json()));
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
