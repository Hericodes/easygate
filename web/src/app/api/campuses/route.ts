import { NextResponse } from "next/server";
import { CAMPUSES, DEFAULT_CAMPUS } from "@/lib/campus";

export const dynamic = "force-static";

/** The schools Look4Event serves, for the phone app's event form. */
export function GET() {
  return NextResponse.json({ campuses: CAMPUSES.map(({ code, name }) => ({ code, name })), default: DEFAULT_CAMPUS });
}
