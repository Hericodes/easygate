import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-20 text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="animate-fade-up mt-4 text-5xl font-medium sm:text-6xl">
        This gate is <em className="font-normal text-brand-600">closed.</em>
      </h1>
      <p className="animate-fade-up mt-4 text-muted" style={{ animationDelay: "80ms" }}>
        We couldn&apos;t find that page. The event may have been removed, or the link is wrong.
      </p>
      <Link href="/" className="btn-primary animate-fade-up mt-8" style={{ animationDelay: "160ms" }}>
        Browse events
      </Link>
    </div>
  );
}
