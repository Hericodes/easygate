/**
 * Detty December decorations (1 December to 6 January; see lib/season.ts). The layout marks the page with
 * <html data-season="christmas">; globals.css dresses event posters from that (snow cap, holly, gold edge),
 * and Snowfall.tsx draws the falling snow. Decoration only: hidden from screen readers, never clickable.
 */

const SPARKLE = "M12 0C12.9 7.4 16.6 11.1 24 12 16.6 12.9 12.9 16.6 12 24 11.1 16.6 7.4 12.9 0 12 7.4 11.1 11.1 7.4 12 0Z";

/**
 * Gold glints that twinkle around something. `spots` are positions in % of the parent (which must be
 * positioned), with a size in px and a delay so they don't all blink together.
 */
export function Sparkles({ spots, className = "" }: { spots: { x: number; y: number; size: number; delay?: number }[]; className?: string }) {
  return (
    <span aria-hidden className={`pointer-events-none absolute inset-0 ${className}`}>
      {spots.map((s, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="sparkle absolute"
          style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, animationDelay: `${s.delay ?? -i * 0.7}s` }}
        >
          <path d={SPARKLE} fill="currentColor" />
        </svg>
      ))}
    </span>
  );
}
