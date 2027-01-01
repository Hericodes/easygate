import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

/** The login token lives in the phone's secure storage (Keychain / Keystore). */
const TOKEN_KEY = "l4e_token";

export const tokenStore = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY),
  set: (token: string) => SecureStore.setItemAsync(TOKEN_KEY, token),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
};

/** Everything else (cached tickets, offline guest lists) is plain JSON in AsyncStorage. */
export async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveJson(key: string, value: unknown) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: the app still works, it just won't remember this offline.
  }
}

/** Keys for things cached per account. Cleared on log out. */
export const cacheKeys = {
  tickets: "l4e_cache_tickets",
  phone: "l4e_cache_phone",
  notificationsSeen: "l4e_notifications_seen",
};

/** Wipes the signed-in person's cached data (tickets, offline guest lists, queued scans). */
export async function clearUserCache() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith("l4e_")));
  } catch {
    // nothing to clear
  }
}
