import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View, type TextInputInstance } from "react-native";
import { EventCard } from "../../components/EventCard";
import { Snowfall } from "../../components/Festive";
import { SearchBox } from "../../components/SearchBox";
import { Button, Chip, EmptyState, ErrorState, Loading, Muted, Notice, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { api, errorMessage } from "../../lib/api";
import { useCampus } from "../../lib/campus";
import { plural } from "../../lib/format";
import type { EventSummary } from "../../lib/types";
import { CATEGORIES, colors, space } from "../../theme";

/** Every upcoming event, two to a row, with search and types. Home opens it with a type or the search box ready. */
export default function ExploreScreen() {
  // `at` changes on every visit from Home, so choosing the same type twice still works.
  const params = useLocalSearchParams<{ q?: string; category?: string; focus?: string; at?: string }>();
  const { user } = useAuth();
  const campus = useCampus() ?? user?.campus ?? null;
  const [query, setQuery] = useState(params.q ?? "");
  const [search, setSearch] = useState((params.q ?? "").trim()); // the query, after the person stops typing
  const [category, setCategory] = useState<string | null>(CATEGORIES.some((c) => c.value === params.category) ? params.category! : null);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const requestId = useRef(0);
  const input = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (!params.at) return;
    const q = params.q ?? "";
    setQuery(q);
    setSearch(q.trim());
    setCategory(CATEGORIES.some((c) => c.value === params.category) ? params.category! : null);
    if (params.focus) {
      const t = setTimeout(() => input.current?.focus(), 250); // once the tab is showing
      return () => clearTimeout(t);
    }
    // Only when opened from somewhere, not while typing here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.at]);

  // Wait until typing pauses before searching.
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 400);
    return () => clearTimeout(t);
  }, [query]);

  const loadFirstPage = useCallback(
    async (mode: "load" | "refresh") => {
      const id = ++requestId.current;
      if (mode === "load") setLoading(true);
      else setRefreshing(true);
      try {
        const page = await api.events({ q: search, category: category ?? "", campus });
        if (id !== requestId.current) return; // a newer search replaced this one
        setEvents(page.events);
        setTotal(page.total);
        setCursor(page.nextCursor);
        setError(null);
        setMoreError(null);
      } catch (err) {
        if (id === requestId.current) setError(errorMessage(err));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [search, category, campus],
  );

  useEffect(() => {
    void loadFirstPage("load");
  }, [loadFirstPage]);

  const loadMore = async () => {
    if (!cursor || loadingMore || loading) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const page = await api.events({ q: search, category: category ?? "", campus, cursor });
      if (id !== requestId.current) return;
      setEvents((prev) => [...prev, ...page.events.filter((e) => !prev.some((p) => p.id === e.id))]);
      setCursor(page.nextCursor);
      setMoreError(null);
    } catch (err) {
      setMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const type = CATEGORIES.find((c) => c.value === category);
  const showAll = () => {
    setQuery("");
    setSearch("");
    setCategory(null);
  };

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.xl }}>
      <View>
        <Title size={28}>{search ? `Results for “${search}”` : (type?.short ?? "Explore events")}</Title>
        <Muted style={{ marginTop: 2 }}>
          {loading ? "Looking…" : `${plural(total, "upcoming event")}${type && search ? ` in ${type.short}` : ""}`}
        </Muted>
      </View>
      <SearchBox ref={input} value={query} onChange={setQuery} placeholder="Search events, venues…" label="Search events" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
        <Chip label="All" active={!category} onPress={() => setCategory(null)} />
        {CATEGORIES.map((c) => (
          <Chip key={c.value} label={c.short} active={category === c.value} onPress={() => setCategory(category === c.value ? null : c.value)} />
        ))}
      </ScrollView>
    </View>
  );

  let body: React.ReactElement | null = null;
  if (loading && events.length === 0) body = <Loading />;
  else if (error && events.length === 0) body = <ErrorState message={error} onRetry={() => loadFirstPage("load")} />;

  const list = body ? [] : events;
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={list}
        numColumns={2}
        keyExtractor={(e) => e.id}
        renderItem={({ item, index }) => (
          <>
            <EventCard event={item} />
            {/* The last one alone on its row stays half-width. */}
            {index === list.length - 1 && index % 2 === 0 ? <View style={{ flex: 1 }} /> : null}
          </>
        )}
        columnWrapperStyle={{ gap: 14 }}
        ItemSeparatorComponent={Gap}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={
          body ?? (
            <EmptyState
              title={search || category ? "No events match" : "No upcoming events yet"}
              body={search || category ? "Try a different search or type of event." : "New events show up here as soon as organizers publish them. Pull down to check again."}
              action={search || category ? <Button title="Show all events" variant="secondary" onPress={showAll} /> : undefined}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.brand} style={{ marginVertical: space.xl }} />
          ) : moreError ? (
            <Notice tone="danger" style={{ marginTop: space.lg }}>
              {`Couldn't load more events. ${moreError}`}
            </Notice>
          ) : events.length > 0 && !cursor ? (
            <Muted style={{ textAlign: "center", marginVertical: space.xl }}>That's everything for now.</Muted>
          ) : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadFirstPage("refresh")} tintColor={colors.brand} />}
      />
      <Snowfall />
    </View>
  );
}

const Gap = () => <View style={{ height: 26 }} />;

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
});
