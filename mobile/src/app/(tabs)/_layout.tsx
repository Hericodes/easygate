import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { AppState, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell } from "../../components/Bell";
import { useAuth } from "../../context/auth";
import { api } from "../../lib/api";
import { checkUnread } from "../../lib/notifications";
import { colors, fonts } from "../../theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const icon =
  (name: IconName, focusedName: IconName) =>
  ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? focusedName : name} color={typeof color === "number" ? undefined : (color ?? undefined)} size={size} />
  );

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const userId = useAuth().user?.id;
  const signedIn = userId !== undefined;
  // The Scan tab appears only for organizers and door staff with events to scan.
  const [canScan, setCanScan] = useState(false);

  useEffect(() => {
    setCanScan(false);
    if (!signedIn) return;
    const check = () =>
      api
        .scanEvents()
        .then(({ events }) => setCanScan(events.length > 0))
        .catch(() => {
          // Offline or failed: keep whatever we knew.
        });
    void check();
    void checkUnread();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void check();
      void checkUnread();
    });
    return () => sub.remove();
  }, [signedIn, userId]);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.page },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
        headerTitleAlign: "left",
        headerRight: () => (signedIn ? <Bell /> : null),
        sceneStyle: { backgroundColor: colors.page },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        // A little taller than the default, which cuts off the bottom of the labels.
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line, height: 60 + insets.bottom },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 15 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Explore", tabBarIcon: icon("compass-outline", "compass") }} />
      <Tabs.Screen name="tickets" options={{ title: "My tickets", tabBarIcon: icon("ticket-outline", "ticket") }} />
      <Tabs.Screen name="saved" options={{ title: "Saved", tabBarIcon: icon("heart-outline", "heart") }} />
      <Tabs.Screen
        name="scan"
        options={{ title: "Scan", href: canScan ? undefined : null, tabBarIcon: icon("scan-outline", "scan") }}
      />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}
