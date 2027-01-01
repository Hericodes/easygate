import { useEffect, useState } from "react";
import type { Listed } from "../lib/admin-types";
import { useApi } from "./useApi";

/** One of the admin lists: the tab and search chosen, and what the server has for them. */
export function useAdminList<T extends Listed>(load: (tab: string, q: string) => Promise<T>, start: { tab?: string; q?: string } = {}) {
  const [tab, setTab] = useState(start.tab ?? ""); // empty: the server's first choice
  const [query, setQuery] = useState(start.q ?? "");
  const [q, setQ] = useState(query.trim()); // the query, after the person stops typing
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 400);
    return () => clearTimeout(t);
  }, [query]);

  const list = useApi(() => load(tab, q), [tab, q]);
  const { data } = list;
  return {
    ...list,
    tab: tab || data?.tab || "",
    setTab,
    query,
    setQuery,
    /** What's loaded belongs to another tab or search. */
    stale: data !== null && ((tab !== "" && data.tab !== tab) || (data.q ?? "") !== q),
  };
}

export type AdminListState<T extends Listed> = ReturnType<typeof useAdminList<T>>;
