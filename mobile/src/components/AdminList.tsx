import type { ReactElement, ReactNode } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { Action } from "../hooks/useAction";
import type { AdminListState } from "../hooks/useAdminList";
import type { Listed } from "../lib/admin-types";
import { colors, radius, space } from "../theme";
import { SearchBox } from "./SearchBox";
import { Toast } from "./Toast";
import { Chip, EmptyState, ErrorState, Loading, Notice } from "./ui";

type Props<T extends Listed, Row> = {
  list: AdminListState<T>;
  rows: readonly Row[];
  render: (row: Row) => ReactElement;
  action: Action;
  /** What the search box says. Left out: this list can't be searched. */
  search?: string;
  top?: ReactNode;
  /** Shown after the rows. */
  end?: ReactNode;
  empty: { title: string; body: string };
};

/** An admin page: tabs, a search box, and the rows for them. */
export function AdminList<T extends Listed, Row extends { id: string }>({ list, rows, render, action, search, top, end, empty }: Props<T, Row>) {
  const ready = list.data !== null && !list.stale;
  // A message belongs to the rows it was about.
  const change = (to: () => void) => {
    action.setNote(null);
    to();
  };
  return (
    <FlatList
      data={ready ? rows : []}
      keyExtractor={(row) => row.id}
      renderItem={({ item }) => render(item)}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={colors.brand} />}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          {search ? <SearchBox value={list.query} onChange={(q) => change(() => list.setQuery(q))} placeholder={search} /> : null}
          {list.data ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
              {list.data.tabs.map((t) => (
                <Chip key={t.value} label={t.count ? `${t.label} (${t.count})` : t.label} active={t.value === list.tab} onPress={() => change(() => list.setTab(t.value))} />
              ))}
            </ScrollView>
          ) : null}
          {top}
          {ready && list.error ? <Notice tone="warning">{`Couldn't update just now: ${list.error}`}</Notice> : null}
          <Toast action={action} />
        </View>
      }
      ListEmptyComponent={ready ? <EmptyState {...empty} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : <Loading />}
      ListFooterComponent={ready && rows.length > 0 && end ? <>{end}</> : undefined}
    />
  );
}

/** A row of an admin list. */
export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[styles.row, style]}>{children}</View>;

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl, flexGrow: 1 },
  row: { gap: space.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 14 },
});
