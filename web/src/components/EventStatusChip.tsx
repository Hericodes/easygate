/** An event's review/lifecycle status: Awaiting fee · Pending review · Not approved · Cancelled · Live · Ended (· Edited). */
export default function EventStatusChip({
  status,
  ended,
  cancelled = false,
  edited = false,
}: {
  status: string;
  ended: boolean;
  cancelled?: boolean;
  /** Changed by the organizer after approval (shown to admins). */
  edited?: boolean;
}) {
  const [cls, label] = cancelled
    ? ["bg-red-50 text-red-700", "Cancelled"]
    : status === "UNPAID"
      ? ["bg-amber-50 text-amber-700", "Awaiting ₦500 fee"]
      : status === "PENDING"
      ? ["bg-amber-50 text-amber-700", "Pending review"]
      : status === "REJECTED"
        ? ["bg-red-50 text-red-700", "Not approved"]
        : ended
          ? ["bg-sand text-muted", "Ended"]
          : ["bg-emerald-50 text-emerald-700", "Live"];
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>
      {edited && !cancelled && status === "APPROVED" && (
        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Edited since approval</span>
      )}
    </span>
  );
}
