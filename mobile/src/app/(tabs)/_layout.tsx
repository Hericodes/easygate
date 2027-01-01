import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { AppState, StyleSheet, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell } from "../../components/Bell";
import { Button } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { checkUnread } from "../../lib/notifications";
import { isOrganizer } from "../../lib/roles";
import { checkScanAccess, forgetScanAccess } from "../../lib/scan-access";
import { nextTicket } from "../../lib/tickets";
import { colors, fonts, space } from "../../theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const icon =
  (name: IconName, focusedName: IconName) =>
  ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? focusedName : name} color={typeof color === "number" ? undefined : (color ?? undefined)} size={size} />
  );

/**
 * The tab bar, as on the website's phone view. The middle button is the quick action: your next ticket, or the ticket
 * scanner for organizers, who also get their Dashboard in place of Explore (which they reach from Home).
 */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id;
  const signedIn = userId !== undefined;
  const organizer = isOrganizer(user);

  useEffect(() => {
    forgetScanAccess();
    if (!signedIn) return;
    const check = () => {
      void checkScanAccess();
      void checkUnread();
    };
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => sub.remove();
  }, [signedIn, userId]);

  const openPass = async () => {
    if (!user) return router.push("/login");
    if (organizer) return router.push("/scan");
    const ticket = await nextTicket();
    if (ticket) router.push({ pathname: "/ticket/[code]", params: { code: ticket.code } });
    else router.navigate("/tickets");
  };

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.page },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
        headerTitleAlign: "left",
        headerRight: () =>
          signedIn ? (
            <Bell />
          ) : (
            <Button title="Sign up" onPress={() => router.push("/signup")} style={{ minHeight: 36, paddingHorizontal: 14, marginRight: space.lg }} />
          ),
        sceneStyle: { backgroundColor: colors.page },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        // A little taller than the default, which cuts off the bottom of the labels.
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line, height: 60 + insets.bottom },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 15 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          headerTitle: () => (
            <Image source={require("../../../assets/brand/logo.png")} style={styles.logo} contentFit="contain" contentPosition="left" accessibilityLabel="Look4Event" />
          ),
          tabBarIcon: icon("home-outline", "home"),
        }}
      />
      <Tabs.Screen name="tickets" options={{ title: "My tickets", tabBarIcon: icon("ticket-outline", "ticket") }} />
      <Tabs.Screen
        name="pass"
        options={{
          title: organizer ? "Scan" : "My pass",
          tabBarAccessibilityLabel: organizer ? "Scan tickets" : "Show my next ticket",
          tabBarActiveTintColor: colors.brand,
          tabBarInactiveTintColor: colors.brand,
          tabBarIcon: () => (
            <View style={styles.pass}>
              <Ionicons name={organizer ? "scan" : "qr-code"} size={18} color={colors.white} />
            </View>
          ),
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            void openPass();
          },
        }}
      />
      <Tabs.Screen name="explore" options={{ title: "Explore", href: organizer ? null : undefined, tabBarIcon: icon("compass-outline", "compass") }} />
      <Tabs.Screen name="dashboard" options={{ title: "Dashboard", href: organizer ? undefined : null, tabBarIcon: icon("grid-outline", "grid") }} />
      <Tabs.Screen name="profile" options={{ title: signedIn ? "Profile" : "Log in", tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  logo: { width: 118, height: 36 },
  pass: { width: 44, height: 30, borderRadius: 9, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
});
