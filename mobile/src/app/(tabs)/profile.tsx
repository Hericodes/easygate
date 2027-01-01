import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Link, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Button, Card, Muted, Notice, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { api, errorMessage } from "../../lib/api";
import { absoluteUrl, API_URL } from "../../lib/config";
import { pendingScanCount } from "../../lib/offline-scan";
import { colors, fonts, space } from "../../theme";

const ROLE_LABEL: Record<string, string> = {
  STUDENT: "Student",
  ORGANIZER: "Organizer",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super admin",
};

export default function ProfileScreen() {
  const { user, refreshUser, signOut } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      await refreshUser();
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [refreshUser]);

  // Re-check on every visit, e.g. after confirming the email in another app.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (!user) return null;
  const avatar = absoluteUrl(user.avatarUrl);
  const unverified = Boolean(user.id) && !user.emailVerifiedAt;

  const resend = async () => {
    setSending(true);
    try {
      const r = await api.resendVerification();
      if (r.alreadyVerified) {
        setSent("Your email is already confirmed.");
        await refresh();
      } else setSent(`We've sent a new link to ${user.email}. Check your spam folder if it isn't there.`);
    } catch (err) {
      Alert.alert("Couldn't send the link", errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const logOut = async () => {
    const pending = await pendingScanCount();
    Alert.alert(
      "Log out?",
      pending
        ? `${pending} check-in${pending === 1 ? "" : "s"} made offline on this phone haven't been uploaded yet. If you log out now, they'll be lost. Connect to the internet and open the scanner first.`
        : "Tickets saved on this phone for offline use will be removed. Log in again to see them.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Log out", style: "destructive", onPress: () => void signOut() },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
          tintColor={colors.brand}
        />
      }
    >
      {offline ? <Notice tone="warning">You're offline. Some details may be out of date.</Notice> : null}

      <View style={styles.header}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.initial]}>
            <Title size={28} style={{ color: colors.brandDark }}>
              {(user.name || "?").charAt(0).toUpperCase()}
            </Title>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Title size={22}>{user.name || "Your profile"}</Title>
          <Muted>{user.email}</Muted>
          {user.role !== "STUDENT" ? <Muted style={{ fontSize: 13 }}>{ROLE_LABEL[user.role] ?? user.role}</Muted> : null}
        </View>
      </View>

      {unverified ? (
        <Notice tone="warning">
          <Text style={{ fontFamily: fonts.semibold, color: colors.warning }}>Confirm your email</Text>
          <Text style={{ color: colors.warning, marginTop: 4, lineHeight: 20 }}>
            {sent ?? "You need to confirm your email before you can get free tickets or send tickets to friends. Open the link we emailed you."}
          </Text>
          {!sent ? (
            <Button title="Send the link again" variant="secondary" onPress={resend} loading={sending} style={{ marginTop: space.md, minHeight: 42 }} />
          ) : null}
        </Notice>
      ) : null}

      {user.id ? (
        // Hidden while offline at launch, when we only know you're signed in, not your details.
        <Card style={{ padding: 0 }}>
          <Row href="/edit-profile" icon="person-outline" label="Edit profile" />
          <Row href="/change-password" icon="lock-closed-outline" label="Change password" />
          {user.role !== "STUDENT" ? <Row href="/earnings" icon="cash-outline" label="Earnings & withdrawals" /> : null}
          <Row href="/orders" icon="receipt-outline" label="Order history" last />
        </Card>
      ) : null}

      <Card style={{ padding: 0 }}>
        <Row href={page("/help", "Help")} icon="help-circle-outline" label="Help & contact" />
        <Row href={page("/refunds", "Refund policy")} icon="return-down-back-outline" label="Refund policy" />
        <Row href={page("/terms", "Terms")} icon="document-text-outline" label="Terms" />
        <Row href={page("/privacy", "Privacy")} icon="shield-checkmark-outline" label="Privacy" last />
      </Card>

      <Button title="Log out" variant="danger" onPress={logOut} />

      <Muted style={{ textAlign: "center", fontSize: 12 }}>
        Profile photos and other organizer tools are on the website: {API_URL.replace(/^https?:\/\//, "")}
      </Muted>
    </ScrollView>
  );
}

/** A page of the website, shown inside the app. */
const page = (path: string, title: string): Href => ({ pathname: "/web", params: { path, title } });

/** A menu row. Its style must be one flat object: Link drops style arrays and functions on its child. */
function Row({ href, icon, label, last }: { href: Href; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; last?: boolean }) {
  return (
    <Link href={href} asChild>
      <Pressable style={StyleSheet.flatten([styles.row, !last && styles.rowBorder])} accessibilityRole="link">
        <Ionicons name={icon} size={20} color={colors.ink} />
        <Text style={{ flex: 1, fontFamily: fonts.medium }}>{label}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.lg },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  initial: { backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
});
