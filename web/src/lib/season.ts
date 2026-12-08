/**
 * The seasonal layer. It switches itself on and off by date, so nothing needs changing in January.
 * Detty December: 1 December to 6 January (Lagos time).
 */
export type Season = {
  key: "detty-december";
  /** Short label for badges, e.g. "Detty December". */
  label: string;
  /** Home page headline (the last word is set in the accent style). */
  headline: [string, string];
  /** One line under the headline. */
  line: string;
};

const DETTY_DECEMBER: Season = {
  key: "detty-december",
  label: "Detty December",
  headline: ["Harmattan nights,", "December plans."],
  line: "Carol nights, owambes, concerts and end-of-year parties at OOU. Find yours, pay in a minute, walk in with your phone.",
};

export function currentSeason(now = new Date()): Season | null {
  const lagos = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Lagos" }));
  const month = lagos.getMonth(); // 0 = Jan
  const day = lagos.getDate();
  if (month === 11 || (month === 0 && day <= 6)) return DETTY_DECEMBER;
  return null;
}
