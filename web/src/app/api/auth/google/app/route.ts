import { NextResponse } from "next/server";
import { z } from "zod";
import { createToken } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { redeemAppLogin } from "@/lib/auth-tokens";
import { clientIp, enforce } from "@/lib/rate-limit";

const schema = z.object({ code: z.string().min(10).max(200), verifier: z.string().min(43).max(128) });

/** The phone app swaps the one-time code it got after "Continue with Google" for its login token. */
export async function POST(req: Request) {
  try {
    await enforce(`google-app:${await clientIp()}`, 30, 900);
    const { code, verifier } = schema.parse(await req.json());
    const user = await redeemAppLogin(code, verifier);
    if (!user) return jsonError("Google sign-in timed out. Please try again.", 400);
    return NextResponse.json({ token: await createToken(user.id, user.sessionVersion) });
  } catch (err) {
    return handleError(err);
  }
}
