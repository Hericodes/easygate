import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { CAMPUS_COOKIE, isCampus } from "@/lib/campus";

/** Switches the campus being browsed: /campus?code=OOU&next=/events. Signed-in users' profiles are updated too. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const rawNext = url.searchParams.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const res = NextResponse.redirect(new URL(next, url.origin));
  if (isCampus(code)) {
    res.cookies.set(CAMPUS_COOKIE, code, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax" });
    const user = await getCurrentUser();
    if (user && user.campus !== code) await prisma.user.update({ where: { id: user.id }, data: { campus: code } });
  }
  return res;
}
