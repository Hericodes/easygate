import Link from "next/link";
import { LookIcon } from "./icons";

/** The flat purple tile with the magnifying-glass mark, on its own. */
export function LogoMark({ size = "md" }: { size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-7 w-7 rounded-lg" : "h-9 w-9 rounded-[10px]";
  const icon = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span className={`grid shrink-0 place-items-center bg-brand-600 text-white ${box}`}>
      <LookIcon className={icon} strokeWidth={2.4} />
    </span>
  );
}

/** The wordmark: "Look4Event" in the display serif, with the 4 as a purple italic numeral. */
export function Wordmark({ className = "text-[22px]", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`font-display font-semibold leading-none tracking-[-0.03em] ${light ? "text-page" : "text-ink"} ${className}`}>
      Look<span className={`mx-[0.04em] italic ${light ? "text-brand-300" : "text-brand-600"}`}>4</span>Event
    </span>
  );
}

/** Logo mark and wordmark, linking home. */
export default function Logo() {
  return (
    <Link href="/" aria-label="Look4Event home" className="group flex items-center gap-2.5">
      <LogoMark />
      <Wordmark />
    </Link>
  );
}
