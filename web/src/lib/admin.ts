import { NextResponse } from "next/server";
import { notFound, redirect } from "next/navigation";
import { handleError, jsonError } from "./api";
import { getCurrentUser, isAdmin, type SessionUser } from "./auth";

/** For admin pages: sends visitors to log in, and hides the page from non-admins. */
export async function requireAdmin(path = "/admin") {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!isAdmin(user)) notFound();
  return user;
}

/** A GET endpoint for the phone app's admin screens: admins only, and never stored by a cache. */
export const adminList = (load: (admin: SessionUser, query: URLSearchParams) => Promise<object>) => async (req: Request) => {
  try {
    const admin = await getCurrentUser();
    if (!admin) return jsonError("Log in first", 401);
    if (!isAdmin(admin)) return jsonError("Admins only", 403);
    return NextResponse.json(await load(admin, new URL(req.url).searchParams), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return handleError(err);
  }
};
