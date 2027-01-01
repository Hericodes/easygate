import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { ToolIntro } from "../../../components/ToolPage";
import { Badge, EmptyState, ErrorState, Field, Loading, Muted, Notice, Text } from "../../../components/ui";
import { useEventTool } from "../../../hooks/useEventTool";
import { plural } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import { colors, fonts, radius, space } from "../../../theme";

/** Everyone holding a ticket, newest first, and whether they've been checked in. */
export default function AttendeesScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { data: tool, error, loading, refreshing, refresh, reload } = useEventTool(id, organizerApi.attendees);
  const [query, setQuery] = useState("");

  if (loading) return <Loading />;
  if (!tool) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { tickets, valid, checkedIn } = tool.data;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? tickets.filter((t) => `${t.name} ${t.email} ${t.code}`.toLowerCase().includes(wanted)) : tickets;

  return (
    <FlatList
      data={shown}
      keyExtractor={(t) => t.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.sm }}>
          <ToolIntro title={tool.overview.event.title} text={valid ? `${plural(valid, "ticket")}, ${checkedIn.toLocaleString("en")} checked in so far.` : "Everyone who gets a ticket shows up here."} />
          {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}
          {tickets.length > 5 ? <Field label="Find someone" value={query} onChangeText={setQuery} placeholder="Name, email or ticket code" autoCapitalize="none" autoCorrect={false} /> : null}
        </View>
      }
      ListEmptyComponent={
        tickets.length ? <Muted style={{ textAlign: "center", padding: space.xl }}>{`Nobody matches “${query.trim()}”.`}</Muted> : <EmptyState title="No tickets yet" body="Share your event link to get going." />
      }
      renderItem={({ item: t }) => (
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: fonts.semibold }}>{t.name}</Text>
            <Muted style={{ fontSize: 13 }} selectable>
              {t.email}
            </Muted>
            <Muted style={{ fontSize: 13 }}>{`${t.ticketType} · ${t.code}`}</Muted>
          </View>
          <Badge label={t.voided ? "Refunded" : t.checkedIn ? "Checked in" : "Not yet"} tone={t.voided ? "danger" : t.checkedIn ? "success" : "info"} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
});
