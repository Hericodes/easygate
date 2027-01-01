import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Confetti } from "../../components/Confetti";
import { Segments } from "../../components/Segments";
import { SignInPrompt } from "../../components/SignInPrompt";
import { Thumb } from "../../components/Thumb";
import { Transactions } from "../../components/Transactions";
import { Badge, Button, EmptyState, ErrorState, Loading, Muted, Notice, Text, Title } from "../../components/ui";
import { openOutside } from "../../components/WebPage";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { dateParts, eventDate, hasEnded } from "../../lib/format";
import { isOurSite, opensInApp, splitUrl } from "../../lib/links";
import { loadTickets, STATUS_LABEL, ticketStatus } from "../../lib/tickets";
import type { GuestEvent, Ticket } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

export default function TicketsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  if (!user) {
    return (
      <SignInPrompt title="Your tickets live here" body="Log in to see the tickets you've bought, with the QR code to show at the door.">
        <Muted>
          Registered for an online event without an account?{" "}
          <Text style={styles.link} onPress={() => router.push("/find-events")} accessibilityRole="link">
            Find my events
          </Text>
        </Muted>
      </SignInPrompt>
    );
  }
  return <Tickets key={user.id} />;
}

type Item = { kind: "ticket"; key: string; at: string; over: boolean; ticket: Ticket } | { kind: "guest"; key: string; at: string; over: boolean; event: GuestEvent };

function Tickets() {
  const router = useRouter();
  const { user } = useAuth();
  const navigation = useNavigation();
  // Set when you've just got a ticket: confetti, as on the website.
  const { got } = useLocalSearchParams<{ got?: string }>();
  const [view, setView] = useState<"upcoming" | "past" | "history">("upcoming");
  const { data, error, loading, refreshing, refresh, reload } = useApi(loadTickets);
  const first = useRef(true);

  // Refresh quietly whenever the tab comes back into view (e.g. after buying). Leaving ends the celebration.
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else void reload();
      return () => navigation.setParams({ got: undefined } as never);
    }, [reload, navigation]),
  );
  useFocusEffect(
    useCallback(() => {
      if (got) setView("upcoming");
    }, [got]),
  );

  // Tickets and online events you're registered for, in one list by date. Refunded tickets and cancelled events go to
  // Past, so Upcoming only shows what still works.
  const items: Item[] = [
    ...(data?.tickets ?? []).map((t) => ({ kind: "ticket" as const, key: t.id, at: t.event.startsAt, over: hasEnded(t.event) || ticketStatus(t) === "refunded", ticket: t })),
    ...(data?.guestEvents ?? []).map((g) => ({ kind: "guest" as const, key: g.registrationId, at: g.startsAt, over: g.ended || g.cancelled, event: g })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const upcoming = items.filter((i) => !i.over);
  const past = items.filter((i) => i.over).reverse();

  const tabs = (
    <Segments
      value={view}
      onChange={setView}
      options={[
        { value: "upcoming", label: "Upcoming", count: upcoming.length },
        { value: "past", label: "Past", count: past.length },
        { value: "history", label: "Transactions" },
      ]}
    />
  );
  if (view === "history") return <Transactions header={tabs} />;
  if (loading) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={view === "past" ? past : upcoming}
        keyExtractor={(i) => i.key}
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.md, flexGrow: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.xs }}>
            {tabs}
            {got ? (
              <View style={styles.hooray} accessibilityLiveRegion="polite">
                <View style={styles.hoorayIcon}>
                  <Ionicons name="sparkles" size={22} color={colors.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Title size={20} style={{ color: colors.white }}>
                    You're in!
                  </Title>
                  <Text style={{ color: "rgba(255,255,255,0.92)", fontSize: 14, lineHeight: 20 }}>Your ticket is ready. Open it to see the QR code for the gate.</Text>
                </View>
              </View>
            ) : null}
            {data?.offline ? (
              <Notice tone="warning">
                {`You're offline. Showing the tickets saved on this phone${data.savedAt ? ` (${eventDate(data.savedAt)})` : ""}. They still work at the gate.`}
              </Notice>
            ) : null}
            {user?.id && !user.emailVerifiedAt ? (
              <Notice tone="warning">
                Registered for an online event without logging in? It shows here once you confirm your email: open the link we emailed you when you signed up.
              </Notice>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (item.kind === "ticket" ? <TicketCard ticket={item.ticket} /> : <GuestCard event={item.event} />)}
        ListEmptyComponent={
          view === "past" ? (
            <EmptyState title="No past tickets" body="Tickets for events you've attended will show up here." />
          ) : (
            <EmptyState
              title="No upcoming tickets"
              body="When you get a ticket, it shows up here with its QR code. Online events you register for show up here too."
              action={<Button title="Find events" onPress={() => router.navigate("/explore")} />}
            />
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      />
      {got ? <Confetti key={got} /> : null}
    </View>
  );
}

/** One of your tickets, with the flyer. Its style must be one flat object: Link drops style arrays and functions on its child. */
function TicketCard({ ticket }: { ticket: Ticket }) {
  const status = ticketStatus(ticket);
  const s = STATUS_LABEL[status];
  const { event } = ticket;
  return (
    <Link href={{ pathname: "/ticket/[code]", params: { code: ticket.code } }} asChild>
      <Pressable style={styles.card} accessibilityRole="link" accessibilityLabel={`${event.title}, ${ticket.ticketType.name}, ${s.label}. View ticket`}>
        <Thumb title={event.title} category={event.category} imageUrl={event.imageUrl} style={styles.flyer} />
        <View style={styles.details}>
          <View style={styles.badges}>
            <Badge label={s.label} tone={s.tone} />
            <Badge label={ticket.ticketType.name} />
          </View>
          <Title size={18} numberOfLines={2} style={{ marginTop: 6 }}>
            {event.title}
          </Title>
          <When at={event.startsAt} />
          <Row icon="location-outline" text={event.venue} />
          <View style={styles.foot}>
            <Muted style={{ flex: 1, fontSize: 11, letterSpacing: 0.6 }} numberOfLines={1}>
              {ticket.code}
            </Muted>
            <Text style={styles.view}>View ticket</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.ink} />
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

/** An online event you're registered for: opens your guest page (meeting link, materials). */
function GuestCard({ event }: { event: GuestEvent }) {
  const router = useRouter();
  const open = () => {
    const path = isOurSite(event.guestUrl) ? splitUrl(event.guestUrl)!.path : "";
    if (opensInApp(path)) router.push({ pathname: "/web", params: { path, title: event.title } });
    else openOutside(event.guestUrl);
  };
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]} accessibilityRole="link" onPress={open}>
      <Thumb title={event.title} category={event.category ?? "OTHER"} imageUrl={event.imageUrl} style={styles.flyer} />
      <View style={styles.details}>
        <View style={styles.badges}>
          <Badge
            label={event.cancelled ? "Cancelled" : event.ended ? "Event ended" : "Registered"}
            tone={event.cancelled ? "danger" : event.ended ? "info" : "success"}
          />
          <Badge label="Online" />
        </View>
        <Title size={18} numberOfLines={2} style={{ marginTop: 6 }}>
          {event.title}
        </Title>
        <When at={event.startsAt} />
        <Row icon="person-outline" text={event.organizerName} />
        <View style={styles.foot}>
          <Ionicons name="videocam-outline" size={15} color={colors.ink} />
          <Text style={[styles.view, { flex: 1 }]}>Open guest page</Text>
          <Ionicons name="arrow-forward" size={14} color={colors.ink} />
        </View>
      </View>
    </Pressable>
  );
}

function When({ at }: { at: string }) {
  const d = dateParts(at);
  return <Row icon="calendar-outline" text={`${d.weekday}, ${d.day} ${d.month} • ${d.time}`} />;
}

function Row({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={14} color={colors.muted} />
      <Muted style={{ flex: 1, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
        {text}
      </Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 14, textDecorationLine: "underline" },
  hooray: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.accent, borderRadius: radius.lg, padding: space.lg },
  hoorayIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  card: {
    flexDirection: "row",
    gap: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: space.md,
  },
  flyer: { width: 96, minHeight: 124 },
  details: { flex: 1, paddingVertical: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  foot: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: "auto", paddingTop: 10 },
  view: { fontFamily: fonts.semibold, fontSize: 13 },
});
