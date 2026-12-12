/**
 * Detty December decorations (1 December to 6 January; see lib/season.ts). The layout marks the page with
 * <html data-season="christmas">, and globals.css styles the rest from that (fairy lights under the header,
 * candy-cane frames on event cards). Everything here is decoration: hidden from screen readers, never
 * clickable, and still for people who ask for reduced motion.
 */

/** Same "random" layout on the server and in the browser, so nothing jumps after loading. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(1225);
const FLAKES = Array.from({ length: 48 }, (_, i) => {
  const size = 5 + rand() * 11;
  return {
    left: rand() * 100,
    top: rand() * 100,
    size,
    crystal: size > 10.5, // the bigger ones are six-armed crystals, the rest soft dots
    dur: 11 + rand() * 12 - size / 2, // bigger (nearer) flakes fall faster
    delay: -rand() * 20,
    drift: (rand() - 0.5) * 60,
    opacity: 0.7 + rand() * 0.3,
    phoneToo: i % 2 === 0, // half as many on phones
  };
});

/** Snow drifting down behind the whole page. */
export function Snowfall() {
  return (
    <div aria-hidden className="snowfall">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className={`snowflake ${f.crystal ? "snowflake-crystal" : "snowflake-dot"} ${f.phoneToo ? "" : "max-sm:hidden"}`}
          style={
            {
              left: `${f.left}%`,
              top: `${f.top}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              "--fall-top": `${f.top}vh`,
              "--drift": `${f.drift}px`,
              animationDuration: `${f.dur}s`,
              animationDelay: `${f.delay}s`,
            } as React.CSSProperties
          }
        >
          {f.crystal && (
            <svg viewBox="0 0 24 24" className="h-full w-full">
              <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
                <path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10" />
                <path d="M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2" />
              </g>
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}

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
