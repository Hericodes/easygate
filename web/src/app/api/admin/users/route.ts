import { adminList } from "@/lib/admin";
import { adminUsers } from "@/lib/admin-lists";

/** ?role= (see USER_TABS) &q= */
export const GET = adminList((admin, query) => adminUsers(admin, { role: query.get("role"), q: query.get("q") }));
