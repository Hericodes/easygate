// Flat, warm initials colours (stable per name).
const TONES = ["bg-brand-600", "bg-[#8a5a2b]", "bg-pine", "bg-[#9c3d1f]", "bg-[#3f382f]"];

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-20 w-20 text-2xl ring-4",
  xl: "h-28 w-28 text-4xl ring-4 sm:h-32 sm:w-32",
};

/** The profile photo, or initials on a flat warm colour (stable per name). */
export default function Avatar({
  name,
  src,
  size = "md",
  online = false,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  /** Shows a small green dot (used for the signed-in user). */
  online?: boolean;
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?";
  const hash = [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
  return (
    <span className="relative inline-flex shrink-0">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          className={`rounded-full bg-sand object-cover ring-2 ring-page ${SIZES[size]}`}
        />
      ) : (
        <span
          className={`grid place-items-center rounded-full font-semibold text-white ring-2 ring-page ${TONES[hash % TONES.length]} ${SIZES[size]}`}
        >
          {initials}
        </span>
      )}
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-accent ring-[3px] ring-white" />
      )}
    </span>
  );
}
