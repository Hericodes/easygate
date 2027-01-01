import { useCallback, useState } from "react";
import { errorMessage } from "../lib/api";

/** The last thing said: a new object each time, even when the words are the same. */
export type Said = { error?: string | null; note?: string | null };

/**
 * Runs one thing at a time for a screen's buttons: which one is busy, and what went wrong or right to show after.
 * A task returns the words to show when it worked, or nothing.
 */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>({});
  // Each takes the place of whatever was said before. Nothing: clears it.
  const setError = useCallback((error: string | null) => setSaid({ error }), []);
  const setNote = useCallback((note: string | null) => setSaid({ note }), []);

  const run = useCallback(async (key: string, task: () => Promise<string | void>) => {
    setBusy(key);
    setSaid({});
    try {
      setNote((await task()) || null);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  }, [setError, setNote]);

  return { busy, said, error: said.error ?? null, note: said.note ?? null, run, setError, setNote };
}

export type Action = ReturnType<typeof useAction>;
