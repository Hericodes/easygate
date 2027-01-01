import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Avatar } from "../../components/Avatar";
import { Countdown } from "../../components/Countdown";
import { GuestRegister, useGuestPage } from "../../components/GuestRegister";
import { Button, Card, EmptyState, ErrorState, Loading, Muted, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api, ApiError } from "../../lib/api";
import { absoluteUrl } from "../../lib/config";
import { dateParts } from "../../lib/format";
import { colors, fonts, space } from "../../theme";

/** A private event, opened with its invite link. Opening it doesn't use the link up; registering does. */
export default function InviteScreen() {
  const { token = "" } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const openGuestPage = useGuestPage();
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();
  const flyerHeight = Math.round(useWindowDimensions().height * 0.4);
  const { data, error, loading, refreshing, refresh, reload } = useApi(
    () =>
      api.invite(token).catch((err) => {
        if (err instanceof ApiError && err.status === 404) return null; // a wrong, cancelled or replaced link
        throw err;
      }),
    [token, user?.id],
  );

  if (loading && !error) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) {
    return (
      <EmptyState
        title="This event is not available"
        body="The link may be wrong, or the organizer has turned it off. Ask them for a new one."
        action={<Button title="See other events" variant="secondary" onPress={() => router.dismissTo("/")} />}
      />
    );
  }

  const { event } = data;
  const flyer = absoluteUrl(event.imageUrl);
  const d = dateParts(event.startsAt);
  const end = event.endsAt ? dateParts(event.endsAt) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      >
        {flyer ? <Image source={{ uri: flyer }} style={{ height: flyerHeight, backgroundColor: colors.ink }} contentFit="contain" transition={150} /> : null}
        <View style={{ padding: space.lg, gap: space.lg }}>
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="lock-closed-outline" size={13} color={colors.muted} />
              <Text style={styles.eyebrow}>Private event · invite only</Text>
            </View>
            <Title size={32} style={{ marginTop: 6, fontFamily: fonts.displayRegular }}>
              {event.title}
            </Title>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <Avatar name={event.organizer.name} url={event.organizer.avatarUrl} size={38} />
            <Muted>
              Invited by <Text style={{ fontFamily: fonts.semibold }}>{event.organizer.name}</Text>
            </Muted>
          </View>
          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>
              {d.weekday}, {d.day} {d.month} {d.year}
            </Text>
            <Muted>
              {end ? `${d.time} – ${end.time}` : `Starts at ${d.time}`} · Online
            </Muted>
          </View>
          <Countdown startsAt={event.startsAt} endsAt={event.endsAt} />

          {data.guestPath ? (
            <Card style={{ gap: space.md }}>
              <View>
                <Title size={20}>You're registered</Title>
                <Muted style={{ marginTop: 4 }}>Everything for this event is on your guest page.</Muted>
              </View>
              <Button title="Open my guest page" onPress={() => openGuestPage(data.guestPath!)} />
            </Card>
          ) : data.used ? (
            <Card style={{ gap: space.md }}>
              <View>
                <Title size={20}>You've registered with this link</Title>
                <Muted style={{ marginTop: 4 }}>Your guest link is in your email. Lost it? We can send it again.</Muted>
              </View>
              <Button title="Send my guest link" variant="secondary" onPress={() => router.push("/find-events")} />
            </Card>
          ) : (
            <GuestRegister
              key={user?.id ?? "guest"}
              entry={{ invite: token }}
              state={data.state}
              ticketTypes={data.ticketTypes}
              organizerName={event.organizer.name}
              needsAccount={data.needsAccount}
              defaultEmail={data.email ?? ""}
              onRegistered={reload}
            />
          )}

          {event.description ? (
            <View>
              <Title size={22}>About this event</Title>
              <Text style={{ lineHeight: 23, marginTop: space.sm }}>{event.description}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.2, textTransform: "uppercase" },
});
