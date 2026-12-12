import Image from "next/image";
import Link from "next/link";
import logoOnLight from "../../public/brand/logo.png";
import logoTagline from "../../public/brand/logo-tagline.png";
import logoOnDark from "../../public/brand/logo-on-dark.png";
import logoWhite from "../../public/brand/logo-white.png";

// The logo files are made from the artwork by scripts/build-brand.mjs.

/** The magnifying glass with its two purple rays, on the logo's black tile (app icon style). */
export function LogoMark({ size = "md" }: { size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-7 w-7" : "h-9 w-9";
  // eslint-disable-next-line @next/next/no-img-element -- a tiny SVG; nothing for the image optimizer to do
  return <img src="/brand/mark.svg" alt="" aria-hidden className={`shrink-0 rounded-[10px] ${box}`} />;
}

/**
 * The look4event wordmark.
 * - `light`: for dark backgrounds (white letters)
 * - `tagline`: with "Find • Discover • Attend"
 * - `white`: all white, for photos and coloured covers
 * Size it with a height class (`h-8`); the width follows.
 */
export function Wordmark({
  className = "h-8",
  light = false,
  tagline = false,
  white = false,
  priority = false,
}: {
  className?: string;
  light?: boolean;
  tagline?: boolean;
  white?: boolean;
  priority?: boolean;
}) {
  const src = white ? logoWhite : light ? logoOnDark : tagline ? logoTagline : logoOnLight;
  // object-contain: if a flex parent stretches the box, the logo keeps its shape (left-aligned).
  return (
    <Image
      src={src}
      alt="look4event"
      priority={priority}
      className={`w-auto max-w-full select-none object-contain object-left ${className}`}
      draggable={false}
    />
  );
}

/** The wordmark, linking home (site header). */
export default function Logo() {
  return (
    <Link href="/" aria-label="Look4Event home" className="flex shrink-0 items-center">
      <Wordmark className="h-10 sm:h-11" priority />
    </Link>
  );
}
