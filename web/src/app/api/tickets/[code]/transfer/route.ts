import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { transferTicket } from "@/lib/transfer";

const schema = z.object({ email: z.string().trim().toLowerCase().email("Enter your friend's email address") });

/** Send a ticket to a friend's account. { email } → { to: their name }. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("Log in first", 401);
    const { code } = await params;
    const { email } = schema.parse(await req.json());
    return NextResponse.json(await transferTicket(user, code, email));
  } catch (err) {
    return handleError(err);
  }
}
