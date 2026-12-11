import { cookies } from "next/headers";
import type { SessionUser } from "./auth";
import { CAMPUS_COOKIE, DEFAULT_CAMPUS, isCampus } from "./campus";

/** The campus being browsed: the picker's choice, else the user's own campus, else the first campus. */
export async function currentCampus(user: SessionUser | null) {
  const chosen = (await cookies()).get(CAMPUS_COOKIE)?.value;
  if (isCampus(chosen)) return chosen;
  if (isCampus(user?.campus)) return user.campus;
  return DEFAULT_CAMPUS;
}
