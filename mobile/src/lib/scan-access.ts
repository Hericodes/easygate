import { useSyncExternalStore } from "react";
import { api } from "./api";

/** Whether you have events to scan at the door (as their organizer or door staff). Checked when the app opens. */
let canScan = false;
const listeners = new Set<() => void>();

function set(value: boolean) {
  if (value === canScan) return;
  canScan = value;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useCanScan = () => useSyncExternalStore(subscribe, () => canScan);
export const forgetScanAccess = () => set(false);

export async function checkScanAccess() {
  try {
    set((await api.scanEvents()).events.length > 0);
  } catch {
    // Offline or failed: keep whatever we knew.
  }
}
