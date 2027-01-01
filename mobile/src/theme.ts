/**
 * Look4Event's "warm editorial" look, matching the website (web/src/app/globals.css):
 * sand-coloured pages, ink text, one purple accent. Headlines use Fraunces (serif), text uses Geist.
 */
export const colors = {
  ink: "#1f1a14",
  muted: "#6e6558",
  line: "#e6dccd",
  page: "#f5efe6",
  paper: "#fffcf7",
  sand: "#ede4d6",
  brand: "#9c0ef7",
  brandDark: "#840bd6",
  brandSoft: "#f8f0ff",
  accent: "#2f7d4f",
  accentSoft: "#e3f0e7",
  hot: "#c2410c",
  hotSoft: "#fbe9dd",
  danger: "#b42318",
  dangerSoft: "#fdecea",
  warning: "#8a5a17",
  warningSoft: "#f8edd9",
  white: "#ffffff",
} as const;

export const fonts = {
  display: "Fraunces_700Bold",
  displayRegular: "Fraunces_500Medium",
  displayItalic: "Fraunces_500Medium_Italic",
  body: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Category labels and colours, as on the website (web/src/lib/format.ts). */
export const CATEGORIES = [
  { value: "PARTY", label: "Party", short: "Parties", color: "#9c3d1f", tint: "#f3e1d6" },
  { value: "CONCERT", label: "Concert", short: "Concerts", color: "#5310cf", tint: "#f4effe" },
  { value: "CONFERENCE", label: "Talk", short: "Talks", color: "#1e4d3a", tint: "#dfe9e2" },
  { value: "SPORTS", label: "Sports", short: "Sports", color: "#2b4a6f", tint: "#dfe6ee" },
  { value: "RELIGIOUS", label: "Religious", short: "Religious", color: "#8a5a17", tint: "#f3e6cf" },
  { value: "OTHER", label: "Other", short: "Other", color: "#3f382f", tint: "#ede4d6" },
] as const;

export function categoryMeta(value: string) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1];
}
