import { adminList } from "@/lib/admin";
import { adminActivity } from "@/lib/admin-lists";

/** ?kind= (see ACTIVITY_TABS) &q= */
export const GET = adminList((_admin, query) => adminActivity({ kind: query.get("kind"), q: query.get("q") }));
