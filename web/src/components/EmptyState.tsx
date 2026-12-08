/** Empty state: a small icon, a title, a line of help, and an optional action. */
export default function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up rounded-2xl border border-dashed border-[#d9cdbb] px-6 py-12 text-center sm:py-14">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sand text-ink">{icon}</span>
      <p className="mt-4 font-display text-2xl font-medium text-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{text}</p>
      {children && <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
