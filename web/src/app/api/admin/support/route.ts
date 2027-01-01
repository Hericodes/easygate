import { adminList } from "@/lib/admin";
import { adminSupport } from "@/lib/admin-lists";

/** ?status=OPEN|CLOSED */
export const GET = adminList((_admin, query) => adminSupport({ status: query.get("status") }));
