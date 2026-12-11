import { Wordmark } from "./Logo";

/** A narrow centred card for one-task pages (forgot password, confirm email…). */
export default function SimpleCard({
  title,
  text,
  children,
}: {
  title: string;
  text?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up mx-auto max-w-md rounded-2xl border border-line bg-paper p-6 sm:p-9">
      <Wordmark className="text-lg" />
      <h1 className="mt-6 text-3xl font-medium sm:text-4xl">{title}</h1>
      {text && <div className="mt-2 text-sm text-muted">{text}</div>}
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
