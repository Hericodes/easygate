/**
 * Links that open the app. The one that ends "Continue with Google" is picked up by lib/google.ts, so the router
 * ignores it (there's no such screen). If it starts the app from closed, just open the app.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (path.includes("google-login")) return initial ? "/" : null;
  return path;
}
