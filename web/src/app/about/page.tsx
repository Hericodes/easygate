import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import PartnerCredit, { PartnerName } from "@/components/PartnerCredit";

export const metadata: Metadata = {
  title: "About · Look4Event",
  description: "Look4Event helps people discover events around them and buy tickets in a few taps. Meet the founders.",
};

const FOUNDERS = [
  { name: "Abdullahi Akorede Lawal", title: "Founder", initials: "AL" },
  { name: "Olayimika Ogunmona", title: "Co-Founder", initials: "OO" },
];

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-2xl py-4 sm:py-8">
      <p className="eyebrow">About</p>
      <h1 className="mt-3 text-4xl font-medium leading-[1.05] sm:text-5xl">
        Find. Discover. <em className="font-normal text-brand-600">Attend.</em>
      </h1>

      <section className="mt-10" aria-labelledby="story">
        <h2 id="story" className="text-2xl font-medium">Our story</h2>
        <div className="mt-3 space-y-4 leading-relaxed text-ink/90">
          <p>
            {SITE.name} helps people discover events happening around them and buy tickets in a few taps, while giving
            organisers a simple way to list events, sell tickets and manage entry.
          </p>
          <p>
            {SITE.name} was founded by Abdullahi Akorede Lawal (Founder) and Olayimika Ogunmona (Co-Founder), and is built in
            partnership with <PartnerName className="font-medium text-ink" />, a venture studio building technology products for
            Nigerian students and communities.
          </p>
        </div>
      </section>

      <section className="mt-10" aria-labelledby="founders">
        <h2 id="founders" className="text-2xl font-medium">Founders</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {FOUNDERS.map((f) => (
            <li key={f.name} className="card flex items-center gap-4 p-4">
              <span
                aria-hidden
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-50 font-display text-lg font-semibold text-brand-700"
              >
                {f.initials}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-ink">{f.name}</p>
                <p className="text-sm text-muted">{f.title}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5 text-sm">
        <PartnerCredit className="text-sm" />
        <nav aria-label="More" className="flex gap-x-5">
          <Link href="/organizers/apply" className="font-semibold text-brand-600 hover:text-brand-800">Host an event</Link>
          <Link href="/help" className="font-semibold text-brand-600 hover:text-brand-800">Help</Link>
        </nav>
      </div>
    </article>
  );
}
