import { useSyncExternalStore } from "react";
import { api } from "./api";
import { cacheKeys, loadJson, saveJson } from "./storage";
import type { AppNotification } from "./types";

/**
 * The bell's "unread" count. The phone remembers when the notifications screen was last opened; anything newer is
 * unread. It's only checked when the app is opened or returned to (never on a timer, which would keep the
 * database busy all day).
 */
let unread = 0;
const listeners = new Set<() => void>();

function setUnread(n: number) {
  if (n === unread) return;
  unread = n;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useUnread = () => useSyncExternalStore(subscribe, () => unread);

export const isNewer = (n: AppNotification, seenAt: number) => new Date(n.at).getTime() > seenAt;

export async function checkUnread() {
  try {
    const [{ notifications }, seenAt] = await Promise.all([api.notifications(), loadJson(cacheKeys.notificationsSeen, 0)]);
    setUnread(notifications.filter((n) => isNewer(n, seenAt)).length);
  } catch {
    // Offline or failed: keep whatever we knew.
  }
}

/** Loads the list for the notifications screen and marks it all as seen. `seenAt` is the previous visit, to highlight what's new. */
export async function openNotifications() {
  const [{ notifications }, seenAt] = await Promise.all([api.notifications(), loadJson(cacheKeys.notificationsSeen, 0)]);
  await saveJson(cacheKeys.notificationsSeen, Date.now());
  setUnread(0);
  return { notifications, seenAt };
}
