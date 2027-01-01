import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { SignInPrompt } from "../../components/SignInPrompt";
import { Badge, Button, EmptyState, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { openOutside } from "../../components/WebPage";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { dateParts, eventDate, timeOnly } from "../../lib/format";
import { isOurSite, opensInApp, splitUrl } from "../../lib/links";
import { loadTickets, STATUS_LABEL, ticketStatus } from "../../lib/tickets";
import type { GuestEvent, Ticket } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

export default function TicketsScreen() {
  const { user } = useAuth();
  if (!user) return <SignInPrompt title="Your tickets live here" body="Log in to see the tickets you've bought, with the QR code to show at the door." />;
  return <Tickets key={user.id} />;
}

function Tickets() {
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

  // Tickets and online events you're registered for, in one list by date.
  type Item = { kind: "ticket"; key: string; at: string; ticket: Ticket } | { kind: "guest"; key: string; at: string; event: GuestEvent };
  const items: Item[] = [
    ...(data?.tickets ?? []).map((t) => ({ kind: "ticket" as const, key: t.id, at: t.event.startsAt, ticket: t })),
    ...(data?.guestEvents ?? []).map((g) => ({ kind: "guest" as const, key: g.registrationId, at: g.startsAt, event: g })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const live = (i: Item) => (i.kind === "ticket" ? ticketStatus(i.ticket) === "valid" : !i.event.ended && !i.event.cancelled);
  const upcoming = items.filter(live);
  const past = items.filter((i) => !live(i)).reverse();
  const sections = [
    ...(upcoming.length ? [{ title: "Upcoming", data: upcoming }] : []),
    ...(past.length ? [{ title: "Past and used", data: past }] : []),
  ];

  return (
    <SectionList
      sections={sections}
      keyExtractor={(i) => i.key}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, flexGrow: 1 }}
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
      renderSectionHeader={({ section }) => <SectionTitle style={{ marginTop: space.lg }}>{section.title}</SectionTitle>}
      renderItem={({ item }) => (item.kind === "ticket" ? <TicketRow ticket={item.ticket} /> : <GuestEventRow event={item.event} />)}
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
          body="Tickets you get show up here, with a QR code to show at the door. Online events you register for show up here too."
          action={<Button title="Find an event" onPress={() => router.navigate("/")} />}
        />
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
}

/** One ticket. The row's style must be one flat object: Link drops style arrays and functions on its child. */
function TicketRow({ ticket }: { ticket: Ticket }) {
  const status = ticketStatus(ticket);
  const s = STATUS_LABEL[status];
  const p = dateParts(ticket.event.startsAt);
  const faded = status !== "valid";
  return (
    <Link href={{ pathname: "/ticket/[code]", params: { code: ticket.code } }} asChild>
      <Pressable style={StyleSheet.flatten([styles.row, faded && { opacity: 0.75 }])} accessibilityRole="link">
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

/** An online event you're registered for: opens your guest page (meeting link, materials). */
function GuestEventRow({ event }: { event: GuestEvent }) {
  const router = useRouter();
  const open = () => {
    const path = isOurSite(event.guestUrl) ? splitUrl(event.guestUrl)!.path : "";
    if (opensInApp(path)) router.push({ pathname: "/web", params: { path, title: event.title } });
    else openOutside(event.guestUrl);
  };
  const p = dateParts(event.startsAt);
  const over = event.ended || event.cancelled;
  return (
    <Pressable
      style={[styles.row, over && { opacity: 0.75 }]}
      accessibilityRole="link"
      onPress={open}
    >
      <View style={styles.date}>
        <Text style={styles.month}>{p.month}</Text>
        <Text style={styles.day}>{p.day}</Text>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Title size={17} numberOfLines={2}>
          {event.title}
        </Title>
        <Muted numberOfLines={1} style={{ fontSize: 13 }}>
          {p.weekday} {timeOnly(event.startsAt)} · Online · {event.organizerName}
        </Muted>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", marginTop: 2 }}>
          <Badge
            label={event.cancelled ? "Cancelled" : event.ended ? "Event ended" : "Registered"}
            tone={event.cancelled ? "danger" : event.ended ? "info" : "success"}
          />
          <Muted style={{ fontSize: 13 }}>Open guest page</Muted>
        </View>
      </View>
      <Ionicons name="videocam-outline" size={24} color={colors.brand} />
    </Pressable>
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
