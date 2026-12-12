/**
 * Builds every logo and icon file from the logo artwork (brand/logo-source.jpg: white and purple on black).
 * Run from web/: `node scripts/build-brand.mjs`. Re-run it if the artwork changes; a higher-resolution
 * source gives sharper results. Writes:
 *  - public/brand/logo.png           dark text, for light pages (no tagline)
 *  - public/brand/logo-tagline.png   dark text with "Find • Discover • Attend"
 *  - public/brand/logo-on-dark.png   white text with tagline, for dark backgrounds
 *  - public/brand/logo-white.png     all white (no tagline), for event covers and photos
 *  - public/brand/mark.svg           the magnifying glass with its two rays, on the black tile
 *  - src/app/icon.png, src/app/apple-icon.png, src/app/opengraph-image.png, public/icons/*.png
 *  - ../mobile/assets/icon.png, adaptive-icon.png, splash-icon.png
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = (p) => path.join(root, p);

const PURPLE = [0x9c, 0x0e, 0xf7]; // the logo's purple (#9c0ef7)
const INK = [0x1f, 0x1a, 0x14]; // the site's text colour
const TILE = "#0a0a0a"; // the logo's black background
// The tagline sits under "event", right of the swoosh, in the source artwork.
const isTagline = (x, y) => x >= 572 && y >= 392;

/** Separates the artwork from its black background: each pixel's colour and how opaque it is. */
async function layers() {
  const { data, info } = await sharp(out("brand/logo-source.jpg")).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const px = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * C;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const max = Math.max(r, g, b);
      let a = max / 255;
      if (a < 0.06) a = 0; // JPEG noise in the black
      // Un-mix from black; then sort into white (the letters) or purple (the 4, rays, swoosh, dots).
      const purple = a > 0 && (max - Math.min(r, g, b)) / max > 0.4;
      px.push({ x, y, a, purple });
    }
  }
  return { px, W, H };
}

/** One colour version of the wordmark, trimmed to its edges. */
async function wordmark({ px, W, H }, { white, purple, tagline, file, height }) {
  const buf = Buffer.alloc(W * H * 4);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const p of px) {
    if (!p.a || (!tagline && isTagline(p.x, p.y))) continue;
    const c = p.purple ? purple : white;
    const i = (p.y * W + p.x) * 4;
    buf[i] = c[0];
    buf[i + 1] = c[1];
    buf[i + 2] = c[2];
    buf[i + 3] = Math.round(p.a * 255);
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  const pad = 4;
  const img = sharp(buf, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0 - pad, top: y0 - pad, width: x1 - x0 + 1 + 2 * pad, height: y1 - y0 + 1 + 2 * pad });
  const png = await (height ? sharp(await img.png().toBuffer()).resize({ height }) : img).png({ compressionLevel: 9 }).toBuffer();
  if (file) await sharp(png).toFile(out(file));
  const meta = await sharp(png).metadata();
  console.log(file ?? "(buffer)", `${meta.width}x${meta.height}`);
  return png;
}

/**
 * The magnifying glass from the logo's first "o", redrawn as a vector so icons stay sharp at any size.
 * Coordinates are in the source artwork's pixels; `size` is the square it's centred in.
 */
function markSvg({ size, markHeight, background, rounded = 0 }) {
  const C = [226.7, 331.7]; // centre of the lens
  const box = { x0: 160, x1: 337, y0: 210, y1: 433 }; // the whole mark, rays to handle
  const s = markHeight / (box.y1 - box.y0);
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const purple = `rgb(${PURPLE.join(",")})`;
  /** A ray: thick at the outer end, thinner towards the lens, rounded at both ends. */
  const ray = ([x1, y1, r1], [x2, y2, r2]) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    const pts = [[x1 + nx * r1, y1 + ny * r1], [x2 + nx * r2, y2 + ny * r2], [x2 - nx * r2, y2 - ny * r2], [x1 - nx * r1, y1 - ny * r1]];
    return `<polygon points="${pts.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ")}" fill="${purple}"/>` +
      `<circle cx="${x1}" cy="${y1}" r="${r1}" fill="${purple}"/><circle cx="${x2}" cy="${y2}" r="${r2}" fill="${purple}"/>`;
  };
  const arc = (r, from, to) => {
    const p = (deg) => [C[0] + r * Math.cos((deg * Math.PI) / 180), C[1] + r * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(2));
    return `M${p(from).join(",")} A${r},${r} 0 0 1 ${p(to).join(",")}`;
  };
  const bg = background ? `<rect width="${size}" height="${size}" rx="${rounded}" fill="${background}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}` +
    `<g transform="translate(${size / 2} ${size / 2}) scale(${s.toFixed(4)}) translate(${-cx} ${-cy})">` +
    `<line x1="${C[0] + 66 * 0.7071}" y1="${C[1] + 66 * 0.7071}" x2="318" y2="422" stroke="#fff" stroke-width="20" stroke-linecap="round"/>` +
    `<circle cx="${C[0]}" cy="${C[1]}" r="58" fill="none" stroke="#fff" stroke-width="17"/>` +
    `<path d="${arc(35, 172, 268)}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>` +
    ray([281.7, 218.3, 7.5], [273.8, 259.5, 4.5]) +
    ray([328.6, 246.4, 7.5], [298.5, 273.5, 4.5]) +
    `</g></svg>`;
}

const png = (svg) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 });

(async () => {
  const L = await layers();
  const WHITE = [255, 255, 255];
  await wordmark(L, { white: INK, purple: PURPLE, tagline: false, file: "public/brand/logo.png" });
  await wordmark(L, { white: INK, purple: PURPLE, tagline: true, file: "public/brand/logo-tagline.png" });
  const onDark = await wordmark(L, { white: WHITE, purple: PURPLE, tagline: true, file: "public/brand/logo-on-dark.png" });
  await wordmark(L, { white: WHITE, purple: WHITE, tagline: false, file: "public/brand/logo-white.png" });

  // Icons: the mark on the logo's black. Browsers and Android get it as is; iOS rounds the corners itself.
  const tile = (size, markHeight, rounded = 0) => markSvg({ size, markHeight, background: TILE, rounded });
  const mark = tile(64, 44, 14);
  writeFileSync(out("public/brand/mark.svg"), mark);
  writeFileSync(
    out("src/lib/brand-mark.ts"),
    `// Made by scripts/build-brand.mjs; don't edit.\n/** The logo's magnifying glass on its black tile, as SVG (64x64), for generated images. */\nexport const MARK_SVG =\n  ${JSON.stringify(mark)};\n\nexport const MARK_DATA_URL = \`data:image/svg+xml;base64,\${Buffer.from(MARK_SVG).toString("base64")}\`;\n`,
  );
  await png(tile(64, 46, 14)).toFile(out("src/app/icon.png"));
  await png(tile(180, 118)).toFile(out("src/app/apple-icon.png"));
  await png(tile(192, 124)).toFile(out("public/icons/icon-192.png"));
  await png(tile(512, 330)).toFile(out("public/icons/icon-512.png"));
  // Maskable: Android crops to a circle, so the mark stays inside the middle 60%.
  await png(tile(512, 250)).toFile(out("public/icons/icon-maskable-512.png"));

  // Mobile app (Expo): store icon, Android adaptive foreground (transparent), and the launch screen: the
  // magnifying glass alone, because the logo intro (mobile/assets/intro.mp4) starts from it.
  await png(tile(1024, 640)).toFile(out("../mobile/assets/icon.png"));
  await png(markSvg({ size: 1024, markHeight: 470 })).toFile(out("../mobile/assets/adaptive-icon.png"));
  await png(markSvg({ size: 512, markHeight: 400 })).toFile(out("../mobile/assets/splash-icon.png"));

  // The picture shown when look4event.com is shared (WhatsApp, X, ...): the logo on black.
  const logo = await sharp(onDark).resize({ width: 860 }).toBuffer();
  const meta = await sharp(logo).metadata();
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: TILE } })
    .composite([{ input: logo, left: Math.round((1200 - meta.width) / 2), top: Math.round((630 - meta.height) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(out("src/app/opengraph-image.png"));
  console.log("icons, splash and share image written");

  // Partner credit: Avenz Lab's "A" (brand/avenz-lab-source.jpg, gold on black) as a one-colour mark in the
  // footer's muted ink, on transparent, for the small "In partnership with" lines.
  await partnerMark("brand/avenz-lab-source.jpg", "public/partners/avenz-lab.png", [0x6e, 0x65, 0x58]);
})();

/** A logo drawn light-on-black, turned into a single colour on transparent and trimmed. */
async function partnerMark(src, file, colour) {
  const { data, info } = await sharp(out(src)).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const buf = Buffer.alloc(W * H * 4);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * C;
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      // Bright metal is solid; the black inlay and background drop out; edges stay soft.
      const a = Math.max(0, Math.min(1, (lum - 28) / 50));
      if (!a) continue;
      const o = (y * W + x) * 4;
      [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]] = [...colour, Math.round(a * 255)];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  await sharp(buf, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize({ height: 120 })
    .png({ compressionLevel: 9 })
    .toFile(out(file));
  console.log(file, "written");
}

