import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { EventCard } from "../../components/EventCard";
import { Chip, EmptyState, ErrorState, Loading, Muted, Notice, Title } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import type { EventSummary } from "../../lib/types";
import { CATEGORIES, colors, fonts, radius, space } from "../../theme";

export default function ExploreScreen() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(""); // the query, after the person stops typing
  const [category, setCategory] = useState<string | null>(null);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const requestId = useRef(0);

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
        const page = await api.events({ q: search || undefined, category: category ?? undefined });
        if (id !== requestId.current) return; // a newer search replaced this one
        setEvents(page.events);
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
    [search, category],
  );

  useEffect(() => {
    void loadFirstPage("load");
  }, [loadFirstPage]);

  const loadMore = async () => {
    if (!cursor || loadingMore || loading) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const page = await api.events({ q: search || undefined, category: category ?? undefined, cursor });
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

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Title size={30}>What's on at OOU</Title>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search events, venues…"
          placeholderTextColor="#a39a8c"
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search events"
          clearButtonMode="while-editing"
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <Chip label="All" active={!category} onPress={() => setCategory(null)} />
        {CATEGORIES.map((c) => (
          <Chip
            key={c.value}
            label={c.short}
            active={category === c.value}
            onPress={() => setCategory(category === c.value ? null : c.value)}
          />
        ))}
      </ScrollView>
    </View>
  );

  let body: React.ReactElement | null = null;
  if (loading && events.length === 0) body = <Loading />;
  else if (error && events.length === 0) body = <ErrorState message={error} onRetry={() => loadFirstPage("load")} />;

  return (
    <FlatList
      data={body ? [] : events}
      keyExtractor={(e) => e.id}
      renderItem={({ item }) => <EventCard event={item} />}
      ItemSeparatorComponent={() => <View style={{ height: space.lg }} />}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={header}
      ListEmptyComponent={
        body ?? (
          <EmptyState
            title={search || category ? "No events match" : "No upcoming events yet"}
            body={search || category ? "Try another search or type of event." : "New events show up here as soon as organizers publish them. Pull down to check again."}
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
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  searchInput: { flex: 1, minHeight: 46, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
});
