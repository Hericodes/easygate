import Image from "next/image";
import { SITE } from "@/lib/site";
import avenzMark from "../../public/partners/avenz-lab.png";

/** The partner's name, linking to their site (new tab) when we have the address. */
export function PartnerName({ className = "" }: { className?: string }) {
  const { name, url } = SITE.partner;
  if (!url) return <span className={className}>{name}</span>;
  return (
    <a href={url} target="_blank" rel="noopener" className={`underline-offset-2 hover:text-ink hover:underline ${className}`}>
      {name}
    </a>
  );
}

/**
 * "In partnership with Avenz Lab": small, muted, with the partner's one-colour mark.
 * For the footer, the About page and the organizer page. Never the header, hero, logo or tickets.
 */
export default function PartnerCredit({
  lead = "In partnership with",
  end = "",
  className = "",
}: {
  lead?: string;
  /** Text after the name, e.g. "." */
  end?: string;
  className?: string;
}) {
  return (
    <p className={`flex items-center gap-1.5 text-xs text-muted ${className}`}>
      <Image src={avenzMark} alt="" aria-hidden className="h-4 w-auto shrink-0" />
      <span>
        {lead} <PartnerName />
        {end}
      </span>
    </p>
  );
}
