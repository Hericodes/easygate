import FlyerImage from "./FlyerImage";
import { categoryMeta } from "@/lib/format";

const TITLE_SIZE = { sm: "text-[12px] leading-tight", md: "text-[1.35rem] leading-[1.05] sm:text-2xl", lg: "text-4xl leading-[1.02] sm:text-5xl" } as const;
const PAD = { sm: "p-2", md: "p-4", lg: "p-7" } as const;

/**
 * An event's cover: the organiser's flyer if they added one, otherwise a typographic poster
 * in the event type's colour (type label, event name, Look4Event at the foot).
 * Flyers are shown whole, except in small thumbnails (`size="sm"`), where they're cropped.
 * Fills its parent, so give the parent a size.
 */
export default function EventCover({
  title,
  category,
  imageUrl,
  size = "md",
  showTitle = true,
  showCategory = true,
  fit,
}: {
  /** Off where a badge sits in the top corner (the category is shown elsewhere). */
  showCategory?: boolean;
  title: string;
  category: string;
  imageUrl?: string | null;
  size?: keyof typeof TITLE_SIZE;
  showTitle?: boolean;
  /** How a flyer fills the frame. Defaults to `cover` for small thumbnails, `contain` otherwise. */
  fit?: "contain" | "cover";
}) {
  if (imageUrl) {
    return <FlyerImage src={imageUrl} alt={`${title} flyer`} fit={fit ?? (size === "sm" ? "cover" : "contain")} />;
  }

  const cat = categoryMeta(category);
  const [c1] = cat.hex;
  return (
    <div className={`grain relative flex h-full w-full flex-col justify-between overflow-hidden text-[#fbf3e6] ${PAD[size]}`} style={{ backgroundColor: c1 }}>
      {size !== "sm" && <p className="eyebrow text-[10px] text-[#fbf3e6]/70 sm:text-[11px]">{showCategory ? cat.label : " "}</p>}
      {showTitle && (
        <p className={`line-clamp-4 font-display font-medium tracking-[-0.02em] ${TITLE_SIZE[size]}`}>{title}</p>
      )}
      {size !== "sm" && (
        <p className="font-display text-[11px] italic text-[#fbf3e6]/60 sm:text-xs">Look4Event</p>
      )}
    </div>
  );
}
