import { useSyncExternalStore } from "react";
import { loadJson, saveJson } from "./storage";

/** The campus being browsed, remembered on this phone. Null until someone picks one (then it's their own, or the first). */
const KEY = "campus"; // no "l4e_" prefix: logging out keeps it
let chosen: string | null = null;
const listeners = new Set<() => void>();

function set(code: string) {
  if (code === chosen) return;
  chosen = code;
  listeners.forEach((l) => l());
}

void loadJson<string | null>(KEY, null).then((saved) => {
  if (saved && !chosen) set(saved);
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useCampus = () => useSyncExternalStore(subscribe, () => chosen);

export function chooseCampus(code: string) {
  set(code);
  void saveJson(KEY, code);
}
