/* eslint-disable @next/next/no-img-element -- uploads are already resized, and next/image would bill each one */

/**
 * An event flyer. `contain` shows the whole flyer (text on flyers must never be cut off) on a dark mat,
 * like a framed poster. `cover` crops, for small thumbnails.
 * Fills its parent, so give the parent a size.
 */
export default function FlyerImage({
  src,
  alt = "",
  fit = "contain",
  eager = false,
}: {
  src: string;
  alt?: string;
  fit?: "contain" | "cover";
  eager?: boolean;
}) {
  const loading = eager ? "eager" : "lazy";
  if (fit === "cover") {
    return <img src={src} alt={alt} loading={loading} decoding="async" className="h-full w-full object-cover" />;
  }
  return (
    <div className="h-full w-full bg-[#1f1a14]">
      <img src={src} alt={alt} loading={loading} decoding="async" className="h-full w-full object-contain" />
    </div>
  );
}
