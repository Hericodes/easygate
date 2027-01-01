import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { CampusPicker } from "../../components/CampusPicker";
import { EventGrid } from "../../components/EventCard";
import { Snowfall, Sparkles } from "../../components/Festive";
import { Ticker } from "../../components/Ticker";
import { TopDeck } from "../../components/TopDeck";
import { Button, EmptyState, ErrorState, Loading, Muted, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api } from "../../lib/api";
import { useCampus } from "../../lib/campus";
import { isOrganizer } from "../../lib/roles";
import { useCanScan } from "../../lib/scan-access";
import { isFestive, SEASON_LABEL } from "../../lib/season";
import { CATEGORIES, colors, fonts, radius, space } from "../../theme";

const GOLD = "#e8c99b";
/** Coming back after this long loads the page again. */
const STALE_MS = 3 * 60e3;

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const campus = useCampus() ?? user?.campus ?? null;
  const loadedAt = useRef(0);
  const { data, error, loading, refreshing, refresh, reload } = useApi(async () => {
    const page = await api.home(campus);
    loadedAt.current = Date.now();
    return page;
  }, [campus]);
  const canScan = useCanScan();
  const organizer = isOrganizer(user);

  useFocusEffect(
    useCallback(() => {
      if (loadedAt.current && Date.now() - loadedAt.current > STALE_MS) void reload();
    }, [reload]),
  );

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Something went wrong."} onRetry={reload} />;

  const festive = isFestive();
  const place = data.campus.short;
  const explore = (params?: Record<string, string>) => router.navigate({ pathname: "/explore", params: { ...params, at: String(Date.now()) } });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}>
        <View style={{ gap: 18 }}>
          {festive ? null : (
            <View>
              <View style={styles.row}>
                <View style={styles.dot} />
                <Text style={styles.eyebrow}>Events and tickets at {place}</Text>
              </View>
              <Title size={44} style={{ marginTop: 12, fontFamily: fonts.displayRegular }}>
                Find what's on{"\n"}
                <Text style={styles.accentLine}>at {place}.</Text>
              </Title>
              <Muted style={{ marginTop: 12, fontSize: 15, lineHeight: 22 }}>
                Parties, concerts, talks and more, on your campus. Pay online and walk in with the QR code on your phone.
              </Muted>
            </View>
          )}
          <View>
            <Pressable style={styles.search} onPress={() => explore({ focus: "1" })} accessibilityRole="search" accessibilityLabel="Search events">
              <Ionicons name="search" size={19} color={colors.muted} />
              <Text style={styles.searchText}>Search events, venues…</Text>
              <View style={styles.searchButton}>
                <Text style={{ color: colors.white, fontFamily: fonts.semibold, fontSize: 14 }}>Search</Text>
              </View>
            </Pressable>
            <Sparkles
              spots={[
                { x: -3, y: -28, size: 20 },
                { x: 44, y: -24, size: 13 },
                { x: 93, y: -32, size: 24 },
                { x: 97, y: 62, size: 13 },
                { x: 58, y: 84, size: 17 },
              ]}
            />
          </View>
          <View style={styles.types}>
            {CATEGORIES.filter((c) => c.value !== "OTHER").map((c) => (
              <Pressable key={c.value} style={[styles.type, { backgroundColor: c.tint }]} onPress={() => explore({ category: c.value })} accessibilityRole="button">
                <Text style={{ color: c.color, fontFamily: fonts.semibold, fontSize: 14 }}>{c.short}</Text>
              </Pressable>
            ))}
          </View>
          <CampusPicker campuses={data.campuses} current={data.campus.code} />
        </View>

        {canScan && !organizer ? (
          <Pressable style={styles.staff} onPress={() => router.push("/scan")} accessibilityRole="button">
            <Ionicons name="scan" size={22} color={colors.brand} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.semibold }}>You're door staff</Text>
              <Muted style={{ fontSize: 13 }}>Scan tickets at the gate</Muted>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ) : null}

        {data.top.length ? (
          <View>
            <View style={[styles.row, { marginBottom: 16 }]}>
              <View style={styles.rule} />
              <Text style={styles.eyebrow}>Top this week</Text>
            </View>
            <TopDeck events={data.top} />
            <Sparkles
              spots={[
                { x: 2, y: 16, size: 24 },
                { x: 91, y: 32, size: 18 },
                { x: 4, y: 66, size: 15 },
                { x: 89, y: 74, size: 26 },
              ]}
            />
          </View>
        ) : (
          <View style={styles.soon}>
            <Text style={[styles.eyebrow, { color: "rgba(245,239,230,0.6)" }]}>Coming soon</Text>
            <Title size={34} style={{ color: colors.page, fontFamily: fonts.displayRegular }}>
              The first events of the season land here.
            </Title>
            <Pressable onPress={() => router.push("/host")} accessibilityRole="link" hitSlop={8}>
              <Text style={styles.goldLink}>Hosting something? Sell tickets on Look4Event</Text>
            </Pressable>
          </View>
        )}

        {data.events.length > 1 ? <Ticker events={data.events} /> : null}

        <View>
          <View style={styles.heading}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>{festive ? `${SEASON_LABEL} at ${place}` : `On campus · ${place}`}</Text>
              <Title size={28} style={{ marginTop: 4, fontFamily: fonts.displayRegular }}>
                Upcoming events
              </Title>
            </View>
            {data.events.length ? (
              <Pressable style={[styles.row, { gap: 3, paddingVertical: 6 }]} onPress={() => explore()} accessibilityRole="link" hitSlop={8}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>See all</Text>
                <Ionicons name="arrow-forward" size={15} color={colors.ink} />
              </Pressable>
            ) : null}
          </View>
          {data.events.length ? (
            <EventGrid events={data.events} />
          ) : (
            <EmptyState
              title="No upcoming events yet"
              body={`New events at ${place} show up here as soon as organizers publish them. Check back soon.`}
              action={
                <Button
                  title={organizer ? "Create an event" : "Hosting an event? Sell tickets here"}
                  variant={organizer ? "primary" : "secondary"}
                  onPress={() => router.push(organizer ? "/manage/new" : "/host")}
                />
              }
            />
          )}
        </View>

        <HostBanner organizer={organizer} place={place} />
        <Footer signedIn={Boolean(user)} />
      </ScrollView>
      <Snowfall />
    </View>
  );
}

const STEPS = [
  ["01", "Apply once", "We verify every organizer, so students trust your event."],
  ["02", "Publish your event", "Upload the flyer and set ticket prices. An admin checks it before it goes live."],
  ["03", "Scan at the gate", "Every ticket has a QR code that only works once."],
] as const;

function HostBanner({ organizer, place }: { organizer: boolean; place: string }) {
  const router = useRouter();
  return (
    <View style={styles.host}>
      <Text style={[styles.eyebrow, { color: GOLD }]}>For organizers</Text>
      <Title size={34} style={{ color: colors.page, marginTop: 10, fontFamily: fonts.displayRegular }}>
        Hosting something at {place}?
      </Title>
      <Text style={styles.hostText}>Sell tickets online, stop fake tickets at the gate, and check guests in with your phone camera.</Text>
      <Pressable style={styles.hostButton} onPress={() => router.push(organizer ? "/manage/new" : "/host")} accessibilityRole="button">
        <Text style={{ fontFamily: fonts.semibold, fontSize: 15 }}>{organizer ? "Create an event" : "Start hosting"}</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.ink} />
      </Pressable>
      <View style={styles.steps}>
        {STEPS.map(([n, title, text]) => (
          <View key={n} style={{ flexDirection: "row", gap: space.lg }}>
            <Text style={styles.stepNumber}>{n}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.page, fontFamily: fonts.semibold }}>{title}</Text>
              <Text style={{ color: "rgba(245,239,230,0.6)", fontSize: 14, lineHeight: 20 }}>{text}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const web = (path: string, title: string): Href => ({ pathname: "/web", params: { path, title } });

function Footer({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const links: [string, Href][] = [
    ["Explore events", "/explore"],
    ["My tickets", "/tickets"],
    ["Saved events", signedIn ? "/saved" : "/login"],
    ["Find my events", "/find-events"],
    ["Host an event", "/host"],
    ["About", web("/about", "About")],
    ["Help", web("/help", "Help")],
    ["Refunds", web("/refunds", "Refunds")],
    ["Terms", web("/terms", "Terms")],
    ["Privacy", web("/privacy", "Privacy")],
  ];
  return (
    <View style={styles.footer}>
      <Image source={require("../../../assets/brand/logo.png")} style={styles.logo} contentFit="contain" contentPosition="left" accessibilityLabel="Look4Event" />
      <Muted style={{ fontSize: 13 }}>© {new Date().getFullYear()} · Made for OOU, Ago-Iwoye</Muted>
      <View style={[styles.row, { gap: 7 }]}>
        <Image source={require("../../../assets/brand/avenz-lab.png")} style={{ width: 17, height: 16 }} contentFit="contain" />
        <Muted style={{ fontSize: 13 }}>In partnership with Avenz Lab</Muted>
      </View>
      <View style={styles.footerLinks}>
        {links.map(([label, href]) => (
          <Pressable key={label} onPress={() => (typeof href === "string" && /^\/(explore|tickets)$/.test(href) ? router.navigate(href) : router.push(href))} accessibilityRole="link" style={{ paddingVertical: 8 }}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, paddingTop: 20, paddingBottom: space.xxl, gap: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  rule: { width: 24, height: 1, backgroundColor: colors.line },
  eyebrow: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase" },
  accentLine: { color: colors.brand, fontFamily: fonts.displayItalic, fontSize: 44, lineHeight: 51 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingLeft: 14,
    paddingRight: 5,
    height: 52,
  },
  searchText: { flex: 1, color: "#a39a8c", fontSize: 16 },
  searchButton: { backgroundColor: colors.brand, borderRadius: 9, height: 40, paddingHorizontal: 16, justifyContent: "center" },
  types: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  type: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  staff: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 14 },
  soon: { aspectRatio: 4 / 5, borderRadius: radius.lg, backgroundColor: colors.ink, padding: 28, justifyContent: "space-between" },
  goldLink: { color: GOLD, fontFamily: fonts.semibold, textDecorationLine: "underline" },
  heading: { flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 14, marginBottom: 20 },
  host: { backgroundColor: "#201a14", borderRadius: radius.lg, padding: 26 },
  hostText: { color: "rgba(245,239,230,0.7)", lineHeight: 22, marginTop: 12 },
  hostButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    backgroundColor: colors.paper,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    height: 48,
    marginTop: 22,
  },
  steps: { gap: 16, borderTopWidth: 1, borderTopColor: "rgba(245,239,230,0.15)", paddingTop: 22, marginTop: 26 },
  stepNumber: { color: GOLD, fontFamily: fonts.displayRegular, fontSize: 18 },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 22, gap: 6 },
  logo: { width: 131, height: 40, marginBottom: 2 },
  footerLinks: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, marginTop: 4 },
});
