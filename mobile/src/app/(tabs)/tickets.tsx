import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { Badge, Button, EmptyState, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { dateParts, eventDate, timeOnly } from "../../lib/format";
import { loadTickets, STATUS_LABEL, ticketStatus } from "../../lib/tickets";
import type { Ticket } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

export default function TicketsScreen() {
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(loadTickets);
  const first = useRef(true);

  // Refresh quietly whenever the tab comes back into view (e.g. after buying).
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void reload();
    }, [reload]),
  );

  if (loading) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const tickets = data?.tickets ?? [];
  const upcoming = tickets.filter((t) => ticketStatus(t) === "valid");
  const past = tickets.filter((t) => ticketStatus(t) !== "valid").reverse();
  const sections = [
    ...(upcoming.length ? [{ title: "Upcoming", data: upcoming }] : []),
    ...(past.length ? [{ title: "Past and used", data: past }] : []),
  ];

  return (
    <SectionList
      sections={sections}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, flexGrow: 1 }}
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
      renderSectionHeader={({ section }) => <SectionTitle style={{ marginTop: space.lg }}>{section.title}</SectionTitle>}
      renderItem={({ item }) => <TicketRow ticket={item} />}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          {data?.offline ? (
            <Notice tone="warning">
              {`You're offline. Showing the tickets saved on this phone${data.savedAt ? ` (${eventDate(data.savedAt)})` : ""}. They still work at the gate.`}
            </Notice>
          ) : null}
          <Link href="/orders" asChild>
            <Pressable style={styles.ordersLink} accessibilityRole="link">
              <Ionicons name="receipt-outline" size={18} color={colors.ink} />
              <Text style={{ flex: 1, fontFamily: fonts.medium }}>Order history</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          </Link>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          title="No tickets yet"
          body="Tickets you get show up here, with a QR code to show at the door."
          action={<Button title="Find an event" onPress={() => router.navigate("/")} />}
        />
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
}

function TicketRow({ ticket }: { ticket: Ticket }) {
  const status = ticketStatus(ticket);
  const s = STATUS_LABEL[status];
  const p = dateParts(ticket.event.startsAt);
  const faded = status !== "valid";
  return (
    <Link href={{ pathname: "/ticket/[code]", params: { code: ticket.code } }} asChild>
      <Pressable style={[styles.row, faded && { opacity: 0.75 }]} accessibilityRole="link">
        <View style={styles.date}>
          <Text style={styles.month}>{p.month}</Text>
          <Text style={styles.day}>{p.day}</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Title size={17} numberOfLines={2}>
            {ticket.event.title}
          </Title>
          <Muted numberOfLines={1} style={{ fontSize: 13 }}>
            {p.weekday} {timeOnly(ticket.event.startsAt)} · {ticket.event.venue}
          </Muted>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center", marginTop: 2 }}>
            <Badge label={s.label} tone={s.tone} />
            <Muted style={{ fontSize: 13 }}>{ticket.ticketType.name}</Muted>
          </View>
        </View>
        {status === "valid" ? <Image source={{ uri: ticket.qr }} style={styles.qr} /> : null}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  ordersLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: space.md,
  },
  date: { width: 52, alignItems: "center", backgroundColor: colors.sand, borderRadius: radius.md, paddingVertical: 8 },
  month: { fontFamily: fonts.semibold, fontSize: 11, textTransform: "uppercase", color: colors.hot },
  day: { fontFamily: fonts.display, fontSize: 22, lineHeight: 24 },
  qr: { width: 52, height: 52, borderRadius: 6 },
});
