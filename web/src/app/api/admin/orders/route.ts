import { adminList } from "@/lib/admin";
import { adminOrders } from "@/lib/admin-lists";

/** ?status= (see ORDER_TABS) &q= */
export const GET = adminList((_admin, query) => adminOrders({ status: query.get("status"), q: query.get("q") }));
