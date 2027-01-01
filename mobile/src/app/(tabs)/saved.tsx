import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { EventCard } from "../../components/EventCard";
import { SignInPrompt } from "../../components/SignInPrompt";
import { Button, EmptyState, ErrorState, Loading, Muted, SectionTitle, Text } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../lib/api";
import { absoluteUrl } from "../../lib/config";
import type { Organizer } from "../../lib/types";
import { colors, fonts, radius, space } from "../../theme";

export default function SavedScreen() {
  const { user } = useAuth();
  if (!user) return <SignInPrompt title="Keep events you like" body="Log in to save events and follow organizers, so you hear about their next one." />;
  return <Saved key={user.id} />;
}

function Saved() {
  const router = useRouter();
  const { data, setData, error, loading, refreshing, refresh, reload } = useApi(api.saved);
  const first = useRef(true);

  // Pick up events saved on the event page since this tab was last open.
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
  const events = data?.events ?? [];
  const following = data?.following ?? [];

  const unfollow = (o: Organizer) =>
    Alert.alert(`Unfollow ${o.name}?`, "You'll stop getting emails about their new events.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unfollow",
        style: "destructive",
        onPress: async () => {
          try {
            await api.follow(o.id, false);
            setData((d) => (d ? { ...d, following: d.following.filter((f) => f.id !== o.id) } : d));
          } catch (err) {
            Alert.alert("Couldn't unfollow", errorMessage(err));
          }
        },
      },
    ]);

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, gap: space.lg, flexGrow: 1 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      <View>
        <SectionTitle>Saved events</SectionTitle>
        {events.length === 0 ? (
          <EmptyState
            title="Nothing saved yet"
            body="Tap the heart on an event to keep it here."
            action={<Button title="Explore events" variant="secondary" onPress={() => router.navigate("/")} />}
          />
        ) : (
          <View style={{ gap: space.lg }}>
            {events.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </View>
        )}
      </View>

      <View>
        <SectionTitle>Organizers you follow</SectionTitle>
        {following.length === 0 ? (
          <Muted>Follow organizers from their event pages to hear when they publish something new.</Muted>
        ) : (
          <View style={{ gap: space.sm }}>
            {following.map((o) => (
              <View key={o.id} style={styles.organizer}>
                {o.avatarUrl ? (
                  <Image source={{ uri: absoluteUrl(o.avatarUrl) ?? undefined }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.initial]}>
                    <Text style={{ fontFamily: fonts.bold, color: colors.brandDark }}>{o.name.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <Text style={{ flex: 1, fontFamily: fonts.medium }}>{o.name}</Text>
                <Button title="Following" variant="secondary" onPress={() => unfollow(o)} style={{ minHeight: 36 }} />
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  organizer: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  initial: { backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
});
