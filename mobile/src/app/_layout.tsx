// One import per weight, so only the fonts the app uses are bundled.
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Fraunces_500Medium_Italic } from "@expo-google-fonts/fraunces/500Medium_Italic";
import { Fraunces_700Bold } from "@expo-google-fonts/fraunces/700Bold";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import Intro, { useIntro } from "../components/Intro";
import { ToastHost } from "../components/Toast";
import { AuthProvider, useAuth } from "../context/auth";
import { isAdmin } from "../lib/roles";
import { colors, fonts } from "../theme";

void SplashScreen.preventAutoHideAsync();

/** A link that opens the app on one page still has Home behind it, to go back to. */
export const unstable_settings = { anchor: "(tabs)" };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_500Medium,
    Fraunces_500Medium_Italic,
    Fraunces_700Bold,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
  });

  const intro = useIntro();

  // First open: the launch screen hands over to the intro, which plays while the app loads beneath it.
  useEffect(() => {
    if (intro.state === "show") void SplashScreen.hideAsync();
  }, [intro.state]);

  return (
    <AuthProvider>
      <StatusBar style={intro.state === "show" ? "light" : "dark"} />
      {fontsLoaded || fontError ? <RootStack introChecking={intro.state === "checking"} /> : null}
      <ToastHost />
      {intro.state === "show" && <Intro onDone={intro.finish} />}
    </AuthProvider>
  );
}

function RootStack({ introChecking }: { introChecking: boolean }) {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !introChecking) void SplashScreen.hideAsync();
  }, [loading, introChecking]);

  if (loading) return null;
  const signedIn = Boolean(user);

  return (
    <Stack
      screenOptions={{
        headerTransparent: false,
        headerStyle: { backgroundColor: colors.page },
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 18 },
        headerBackTitleStyle: { fontFamily: fonts.body },
        contentStyle: { backgroundColor: colors.page },
      }}
    >
      {/* Open to everyone: browsing events doesn't need an account. Tabs first, so they're the first screen. */}
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="event/[slug]" options={{ title: "" }} />
      <Stack.Screen name="invite/[token]" options={{ title: "You're invited" }} />
      <Stack.Screen name="organizer/[id]" options={{ title: "Organizer" }} />
      <Stack.Screen name="find-events" options={{ title: "Find my events" }} />
      <Stack.Screen name="host" options={{ title: "Host an event" }} />
      <Stack.Screen name="web" options={{ title: "" }} />
      {/* Logging in removes these, which brings people back to the page they were on. */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ title: "Log in" }} />
        <Stack.Screen name="signup" options={{ title: "Create an account" }} />
        <Stack.Screen name="forgot-password" options={{ title: "Reset your password" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="payment/[reference]" options={{ title: "Payment", gestureEnabled: false }} />
        <Stack.Screen name="ticket/[code]" options={{ title: "Your ticket" }} />
        <Stack.Screen name="saved" options={{ title: "Saved" }} />
        <Stack.Screen name="scan" options={{ title: "Scan tickets" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="earnings" options={{ title: "Earnings" }} />
        <Stack.Screen name="bank-account" options={{ title: "Bank account" }} />
        <Stack.Screen name="manage/new" options={{ title: "Create an event" }} />
        <Stack.Screen name="manage/[id]/index" options={{ title: "Your event" }} />
        <Stack.Screen name="manage/[id]/edit" options={{ title: "Edit event" }} />
        <Stack.Screen name="manage/[id]/attendees" options={{ title: "Attendees" }} />
        <Stack.Screen name="manage/[id]/guests" options={{ title: "Guests" }} />
        <Stack.Screen name="manage/[id]/access" options={{ title: "Invites and codes" }} />
        <Stack.Screen name="manage/[id]/links" options={{ title: "Share links" }} />
        <Stack.Screen name="manage/[id]/materials" options={{ title: "Guest materials" }} />
        <Stack.Screen name="manage/[id]/promo" options={{ title: "Promo codes" }} />
        <Stack.Screen name="manage/[id]/staff" options={{ title: "Door staff" }} />
        <Stack.Screen name="manage/[id]/settings" options={{ title: "Edit or cancel" }} />
        <Stack.Screen name="manage/[id]/guest-preview" options={{ title: "Guest page preview" }} />
        <Stack.Screen name="orders" options={{ title: "Transactions" }} />
        <Stack.Screen name="edit-profile" options={{ title: "Edit profile" }} />
        <Stack.Screen name="change-password" options={{ title: "Change password" }} />
        <Stack.Screen name="delete-account" options={{ title: "Delete my account" }} />
        <Stack.Screen name="scanner/[eventId]" options={{ title: "Scan tickets" }} />
      </Stack.Protected>
      <Stack.Protected guard={isAdmin(user)}>
        <Stack.Screen name="admin/index" options={{ title: "Admin" }} />
        <Stack.Screen name="admin/events" options={{ title: "Events" }} />
        <Stack.Screen name="admin/organizers" options={{ title: "Organizers" }} />
        <Stack.Screen name="admin/orders" options={{ title: "Orders and refunds" }} />
        <Stack.Screen name="admin/payouts" options={{ title: "Payouts" }} />
        <Stack.Screen name="admin/support" options={{ title: "Help requests" }} />
        <Stack.Screen name="admin/users" options={{ title: "Users" }} />
        <Stack.Screen name="admin/activity" options={{ title: "Activity" }} />
      </Stack.Protected>
    </Stack>
  );
}
