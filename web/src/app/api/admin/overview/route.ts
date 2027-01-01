import { adminList } from "@/lib/admin";
import { adminOverview, adminWaiting } from "@/lib/admin-lists";

/** The app's admin home: what's waiting, the headline numbers and the latest payments. */
export const GET = adminList(async () => {
  const [waiting, overview] = await Promise.all([adminWaiting(), adminOverview()]);
  return { waiting, ...overview };
});
