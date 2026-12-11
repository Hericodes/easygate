import Link from "next/link";

/** Shared frame for Terms, Privacy and Refunds: title, last-updated date, body, and links to the others. */
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  const others = [
    ["/terms", "Terms of use"],
    ["/privacy", "Privacy policy"],
    ["/refunds", "Refund policy"],
    ["/help", "Help"],
  ].filter(([href]) => !title.toLowerCase().startsWith(href.slice(1, 5)));
  return (
    <article className="mx-auto max-w-2xl py-4 sm:py-8">
      <p className="eyebrow">Last updated {updated}</p>
      <h1 className="mt-3 text-4xl font-medium sm:text-5xl">{title}</h1>
      <div className="legal mt-6">{children}</div>
      <nav aria-label="Policies" className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm">
        {others.map(([href, label]) => (
          <Link key={href} href={href} className="font-semibold text-brand-600 hover:text-brand-800">
            {label}
          </Link>
        ))}
      </nav>
    </article>
  );
}
