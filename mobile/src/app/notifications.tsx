import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { EmptyState, ErrorState, Loading, Muted, Text } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { absoluteUrl } from "../lib/config";
import { eventDate } from "../lib/format";
import { isNewer, openNotifications } from "../lib/notifications";
import type { AppNotification } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";

const ICON: Record<AppNotification["kind"], { name: React.ComponentProps<typeof Ionicons>["name"]; bg: string; fg: string }> = {
  reminder: { name: "calendar-outline", bg: colors.brandSoft, fg: colors.brandDark },
  payment: { name: "cash-outline", bg: colors.warningSoft, fg: colors.warning },
  organizer: { name: "ribbon-outline", bg: colors.brandSoft, fg: colors.brandDark },
  admin: { name: "shield-checkmark-outline", bg: colors.sand, fg: colors.ink },
  sales: { name: "trending-up-outline", bg: colors.accentSoft, fg: colors.accent },
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(openNotifications);

  if (loading) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  /** Opens the matching screen in the app, or the website for things the app doesn't have (organizer and admin tools). */
  const open = (href: string) => {
    const path = href.split(/[?#]/)[0];
    const [, section, id, more] = path.split("/");
    if (path === "/organizer/payouts") router.push("/earnings");
    else if (path === "/tickets/history") router.push("/orders");
    else if (section === "tickets" && id && !more) router.push({ pathname: "/ticket/[code]", params: { code: id } });
    else if (section === "events" && id && !more) router.push({ pathname: "/event/[slug]", params: { slug: id } });
    else if (section === "organizer" && id === "events" && more && path.endsWith("/scan")) {
      router.push({ pathname: "/scanner/[eventId]", params: { eventId: more } });
    } else void WebBrowser.openBrowserAsync(absoluteUrl(href)!);
  };

  return (
    <FlatList
      data={data?.notifications ?? []}
      keyExtractor={(n) => n.id}
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl, flexGrow: 1 }}
      ListEmptyComponent={<EmptyState title="You're all caught up" body="Event reminders, payouts and other updates show up here." />}
      renderItem={({ item: n }) => {
        const icon = ICON[n.kind] ?? ICON.reminder;
        const fresh = isNewer(n, data?.seenAt ?? 0);
        return (
          <Pressable accessibilityRole="button" onPress={() => open(n.href)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
            <View style={[styles.icon, { backgroundColor: icon.bg }]}>
              <Ionicons name={icon.name} size={20} color={icon.fg} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold }}>{n.title}</Text>
              <Muted>{n.body}</Muted>
              <Muted style={{ fontSize: 12 }}>{eventDate(n.at)}</Muted>
            </View>
            {fresh ? <View style={styles.dot} accessible accessibilityLabel="New" /> : null}
          </Pressable>
        );
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.hot, marginTop: 5 },
});
