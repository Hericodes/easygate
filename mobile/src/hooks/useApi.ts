import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/api";

/**
 * Loads something from the API with loading, refreshing and error states.
 * `reload()` shows the full-screen spinner only if nothing has loaded yet; `refresh()` is for pull-to-refresh.
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const hasData = useRef(false);
  hasData.current = data !== null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (mode: "load" | "refresh" | "quiet") => {
    if (mode === "refresh") setRefreshing(true);
    if (mode === "load") setLoading(true);
    try {
      const result = await loadRef.current();
      if (!mounted.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (mounted.current) setError(errorMessage(err));
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void run("load");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return {
    data,
    setData,
    error,
    loading: loading && data === null,
    refreshing,
    // Stable identity, so it's safe in useFocusEffect / effect dependencies.
    reload: useCallback(() => run(hasData.current ? "quiet" : "load"), [run]),
    refresh: useCallback(() => run("refresh"), [run]),
  };
}
