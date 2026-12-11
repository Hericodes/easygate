import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Badge, EmptyState, ErrorState, Loading, Muted, Title } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { api } from "../../lib/api";
import { eventDate } from "../../lib/format";
import { colors, radius, space } from "../../theme";

/** Door scanning: pick one of the events you organize or are door staff for. */
export default function ScanEventsScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.scanEvents);

  if (loading) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <FlatList
      data={data?.events ?? []}
      keyExtractor={(e) => e.id}
      contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={<Muted style={{ marginBottom: space.xs }}>Choose the event you're checking guests in for.</Muted>}
      ListEmptyComponent={
        <EmptyState
          title="No events to scan"
          body="Events you organize, or are door staff for, show up here from a day before they start."
        />
      }
      renderItem={({ item }) => (
        <Link href={{ pathname: "/scanner/[eventId]", params: { eventId: item.id, title: item.title } }} asChild>
          <Pressable style={styles.row} accessibilityRole="link">
            <View style={{ flex: 1, gap: 4 }}>
              <Title size={18}>{item.title}</Title>
              <Muted style={{ fontSize: 13 }}>
                {eventDate(item.startsAt)} · {item.venue}
              </Muted>
              <Badge label={item.role === "owner" ? "Your event" : "Door staff"} tone={item.role === "owner" ? "brand" : "info"} />
            </View>
            <Ionicons name="scan" size={26} color={colors.brand} />
          </Pressable>
        </Link>
      )}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: space.lg,
  },
});
