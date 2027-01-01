import { appScreen, isOurSite, screenPath } from "../lib/links";

/**
 * Links that open the app. The one that ends "Continue with Google" is picked up by lib/google.ts, so the router
 * ignores it (there's no such screen). If it starts the app from closed, just open the app.
 * Look4Event web links tapped in another app (android.intentFilters in app.json) open the same page here.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (path.includes("google-login")) return initial ? "/" : null;
  if (isOurSite(path)) return screenPath(appScreen(path) ?? "/");
  return path;
}
