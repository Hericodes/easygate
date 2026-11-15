import Link from "next/link";
import { LookIcon } from "./icons";

/** The gradient tile with the magnifying-glass mark, on its own. */
export function LogoMark({ size = "md" }: { size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-8 w-8 rounded-xl" : "h-11 w-11 rounded-2xl";
  const icon = size === "sm" ? "h-4.5 w-4.5" : "h-6 w-6";
  return (
    <span className={`brand-gradient grid shrink-0 place-items-center text-white shadow-lg shadow-brand-600/30 ${box}`}>
      <LookIcon className={icon} strokeWidth={2.4} />
    </span>
  );
}

/** Logo tile, wordmark and tagline, linking home. */
export default function Logo() {
  return (
    <Link href="/" aria-label="Look4Event home" className="group flex items-center gap-2.5">
      <span className="transition duration-300 group-hover:-rotate-6">
        <LogoMark />
      </span>
      <span className="leading-none">
        <span className="flex items-center text-[21px] font-extrabold tracking-tight text-ink">
          Look
          <span
            aria-hidden
            className="mx-[3px] grid h-[21px] w-[17px] -rotate-6 place-items-center rounded-[6px] bg-linear-to-br from-pink-500 to-brand-600 text-[14px] leading-none text-white shadow-sm shadow-pink-500/40 transition duration-300 group-hover:rotate-0"
          >
            4
          </span>
          <span className="text-brand-600">Event</span>
        </span>
        <span className="mt-1 block text-[11px] font-medium text-muted">Events. Tickets. Memories.</span>
      </span>
    </Link>
  );
}
