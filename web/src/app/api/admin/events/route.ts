import { adminList } from "@/lib/admin";
import { adminEvents } from "@/lib/admin-lists";

/** ?status= (see EVENT_TABS) &q= */
export const GET = adminList((_admin, query) => adminEvents({ status: query.get("status"), q: query.get("q") }));
