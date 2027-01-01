import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { Avatar } from "../../components/Avatar";
import { EventCard } from "../../components/EventCard";
import { Button, ErrorState, Loading, Muted, SectionTitle, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../lib/api";
import { dateParts, plural } from "../../lib/format";
import { colors, fonts, space } from "../../theme";

/** An organizer's public page: who they are and their upcoming events. */
export default function OrganizerScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { data, setData, error, loading, refreshing, refresh, reload } = useApi(() => api.organizer(id), [id, user?.id]);
  const [busy, setBusy] = useState(false);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Organizer not found"} onRetry={reload} />;
  const { organizer: o, events, following } = data;
  const since = dateParts(o.since);

  const toggleFollow = async () => {
    if (!user) return router.push("/login");
    setBusy(true);
    try {
      const r = await api.follow(o.id, !following);
      setData((d) => (d ? { ...d, following: r.following, organizer: { ...d.organizer, followers: r.followers } } : d));
    } catch (err) {
      Alert.alert(following ? "Couldn't unfollow" : "Couldn't follow", errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
        <Avatar name={o.name} url={o.avatarUrl} size={80} />
        <View style={{ flex: 1, gap: 4 }}>
          {o.verified ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
              <Text style={{ color: colors.accent, fontFamily: fonts.semibold, fontSize: 13 }}>Verified organizer</Text>
            </View>
          ) : null}
          <Title size={26}>{o.name}</Title>
          {o.orgName ? <Muted>{o.orgName}</Muted> : null}
        </View>
      </View>
      {o.bio ? <Text style={{ lineHeight: 22 }}>{o.bio}</Text> : null}
      <Muted style={{ fontSize: 13 }}>
        {plural(o.hosted, "event")} · {plural(o.followers, "follower")} · on Look4Event since {since.month} {since.year}
      </Muted>
      {user?.id === o.id ? null : (
        <Button title={following ? "Following" : "Follow"} variant={following ? "secondary" : "primary"} onPress={toggleFollow} loading={busy} />
      )}

      <View>
        <SectionTitle>Upcoming events</SectionTitle>
        {events.length === 0 ? (
          <Muted>Nothing coming up right now. Follow {o.name} to get an email when they announce their next event.</Muted>
        ) : (
          <View style={{ gap: space.lg }}>
            {events.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
