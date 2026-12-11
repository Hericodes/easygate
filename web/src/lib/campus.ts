/**
 * The schools Look4Event serves. To add a campus, add a line here: it appears in the campus picker,
 * on sign-up and in the organizer's event form. `code` is stored on users and events, so never change one.
 */
export type Campus = { code: string; name: string; short: string; town: string };

export const CAMPUSES: Campus[] = [
  { code: "OOU", name: "Olabisi Onabanjo University", short: "OOU", town: "Ago-Iwoye" },
  // { code: "UNILAG", name: "University of Lagos", short: "UNILAG", town: "Akoka" },
];

export const DEFAULT_CAMPUS = CAMPUSES[0].code;

/** Cookie remembering which campus a visitor is browsing (signed-in users use their profile's campus). */
export const CAMPUS_COOKIE = "l4e_campus";

export const isCampus = (code: string | null | undefined): code is string => CAMPUSES.some((c) => c.code === code);

export function campusInfo(code: string | null | undefined): Campus {
  return CAMPUSES.find((c) => c.code === code) ?? CAMPUSES[0];
}

/** True when there's more than one campus, so pickers and labels are worth showing. */
export const multiCampus = () => CAMPUSES.length > 1;

/** Kept for older imports: the first campus. */
export const CAMPUS = DEFAULT_CAMPUS;
export const CAMPUS_FULL = CAMPUSES[0].name;
