import type { ReviewStatus } from "./organizer-types";

/** Where an organizer's event stands, as on the website (web/src/components/EventStatusChip.tsx). */
export function eventStatus({ status, cancelled, ended }: { status: ReviewStatus; cancelled: boolean; ended: boolean }): {
  label: string;
  tone: "success" | "warning" | "danger" | "info";
} {
  if (cancelled) return { label: "Cancelled", tone: "danger" };
  if (status === "UNPAID") return { label: "Awaiting fee", tone: "warning" };
  if (status === "PENDING") return { label: "Pending review", tone: "warning" };
  if (status === "REJECTED") return { label: "Not approved", tone: "danger" };
  return ended ? { label: "Ended", tone: "info" } : { label: "Live", tone: "success" };
}
