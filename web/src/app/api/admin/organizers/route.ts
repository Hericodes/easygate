import { adminList } from "@/lib/admin";
import { adminOrganizers } from "@/lib/admin-lists";
import { VERIFY_CHECKLIST } from "@/lib/organizer-verification";

export const GET = adminList(async () => ({ ...(await adminOrganizers()), checklist: VERIFY_CHECKLIST }));
