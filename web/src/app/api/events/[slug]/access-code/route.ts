import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, jsonError } from "@/lib/api";
import { clientIp } from "@/lib/rate-limit";
import { checkAccessCode, codeEventBySlug } from "@/lib/guests";

const schema = z.object({ code: z.string().max(40) });

/** The "Enter your code" step of a code-only event. Checking never uses the code up; registering does. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const event = await codeEventBySlug(slug);
    if (!event) return jsonError("This event is not available", 404);
    const { code } = schema.parse(await req.json());
    if (!code.trim()) return jsonError("Enter your access code");
    await checkAccessCode(event.id, code, await clientIp());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
