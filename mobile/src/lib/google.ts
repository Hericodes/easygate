import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { api } from "./api";
import { API_URL } from "./config";

/** The website sends the browser here when Google is done (see app/+native-intent.ts). */
const RETURN_URL = "look4event://google-login";

const ERRORS: Record<string, string> = {
  "google-expired": "Google sign-in timed out. Please try again.",
  "google-not-configured": "Google sign-in isn't available right now. Use your email and password.",
};

/**
 * "Continue with Google": the website's own Google sign-in, in a secure browser window. It answers with a one-time
 * code that only works together with the secret made here, which never leaves the app until the swap. Returns a login
 * token, or null if they closed the browser or cancelled.
 */
export async function googleSignIn(): Promise<string | null> {
  const bytes = Crypto.getRandomBytes(32);
  const verifier = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = digest.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/api/auth/google?app=${challenge}`, RETURN_URL);
  if (result.type !== "success") return null;

  const param = (name: string) => {
    const value = result.url.match(new RegExp(`[?&]${name}=([^&#]*)`))?.[1];
    return value ? decodeURIComponent(value) : null;
  };
  const error = param("error");
  if (error === "google-cancelled") return null;
  const code = param("code");
  if (error || !code) throw new Error(ERRORS[error ?? ""] ?? "We couldn't sign you in with Google. Please try again.");
  return (await api.googleLogin(code, verifier)).token;
}
