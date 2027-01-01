import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { changePin, createPin, resetPin } from "@/lib/withdrawal-pin";

const schema = z.object({
  /** The new PIN. */
  pin: z.string().max(10),
  /** To change a PIN: the one in use now. */
  currentPin: z.string().max(10).optional(),
  /** To reset a forgotten PIN: the code we emailed. */
  code: z.string().max(20).optional(),
  /** To create the first PIN, on accounts that have a password. */
  password: z.string().max(200).optional(),
});

/** Creates, changes or resets the withdrawal PIN, depending on what's sent with it. */
export async function PUT(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
    const { pin, currentPin, code, password } = schema.parse(await req.json());
    if (code !== undefined) await resetPin(user.id, code, pin);
    else if (currentPin !== undefined) await changePin(user.id, currentPin, pin);
    else await createPin(user.id, pin, password);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
