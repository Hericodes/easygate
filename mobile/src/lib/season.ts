const LAGOS_OFFSET_MS = 60 * 60 * 1000;

/**
 * The seasonal look. Detty December: 1 December to 6 January, Lagos time. It switches itself on and off by date,
 * like the website's (web/src/lib/season.ts).
 */
export function isFestive(now = Date.now()) {
  const lagos = new Date(now + LAGOS_OFFSET_MS);
  const month = lagos.getUTCMonth(); // 0 = Jan
  return month === 11 || (month === 0 && lagos.getUTCDate() <= 6);
}

export const SEASON_LABEL = "Detty December";
