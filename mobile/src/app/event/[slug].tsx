import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { QuantityPicker } from "../../components/QuantityPicker";
import { Badge, Button, Card, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../lib/api";
import { absoluteUrl, API_URL, MAX_PER_ORDER } from "../../lib/config";
import { eventDate, hasEnded, naira, plural, ticketsLeft } from "../../lib/format";
import { buyerPrice, ticketFee } from "../../lib/pricing";
import type { TicketType } from "../../lib/types";
import { categoryMeta, colors, fonts, radius, space } from "../../theme";

export default function EventScreen() {
  const { slug = "" } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(() => api.event(slug), [slug]);
  const event = data?.event;

  // Whether you saved this event / follow its organizer comes from /api/saved.
  const [saved, setSaved] = useState(false);
  const [following, setFollowing] = useState(false);
  const [savedKnown, setSavedKnown] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<"save" | "follow" | null>(null);

  useEffect(() => {
    if (!event) return;
    api
      .saved()
      .then((s) => {
        setSaved(s.events.some((e) => e.id === event.id));
        setFollowing(s.following.some((o) => o.id === event.organizerId));
        setSavedKnown(true);
      })
      .catch(() => setSavedKnown(true));
  }, [event]);

  // Pick the first ticket type that's still available.
  useEffect(() => {
    if (!event || selected) return;
    const first = event.ticketTypes.find((t) => ticketsLeft(t) > 0);
    if (first) setSelected(first.id);
  }, [event, selected]);

  if (loading) return <Loading />;
  if (error || !event) return <ErrorState message={error ?? "Event not found"} onRetry={reload} />;

  const cat = categoryMeta(event.category);
  const flyer = absoluteUrl(event.imageUrl);
  const cancelled = Boolean(event.cancelledAt);
  const ended = hasEnded(event);
  const canBuy = !cancelled && !ended;
  const ticket = event.ticketTypes.find((t) => t.id === selected) ?? null;
  const maxQty = ticket ? Math.max(1, Math.min(MAX_PER_ORDER, event.maxPerUser, ticketsLeft(ticket))) : 1;
  const qty = Math.min(quantity, maxQty);

  const toggleSave = async () => {
    setToggling("save");
    try {
      const r = await api.saveEvent(event.slug, !saved);
      setSaved(r.saved);
    } catch (err) {
      Alert.alert("Couldn't save", errorMessage(err));
    } finally {
      setToggling(null);
    }
  };

  const toggleFollow = async () => {
    setToggling("follow");
    try {
      const r = await api.follow(event.organizerId, !following);
      setFollowing(r.following);
    } catch (err) {
      Alert.alert(following ? "Couldn't unfollow" : "Couldn't follow", errorMessage(err));
    } finally {
      setToggling(null);
    }
  };

  const buy = async () => {
    if (!ticket) return;
    setBuying(true);
    setBuyError(null);
    try {
      const { redirectUrl, reference } = await api.createOrder(ticket.id, qty);
      if (ticket.priceKobo === 0) {
        Alert.alert("You're in", `Your ${plural(qty, "ticket")} for ${event.title} ${qty === 1 ? "is" : "are"} in My tickets.`);
        router.navigate("/tickets");
      } else {
        const url = redirectUrl.startsWith("/") ? `${API_URL}${redirectUrl}` : redirectUrl;
        router.push({ pathname: "/payment/[reference]", params: { reference, url } });
      }
      void refresh();
    } catch (err) {
      setBuyError(errorMessage(err));
    } finally {
      setBuying(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: "",
          headerRight: () =>
            savedKnown ? (
              <Pressable
                onPress={toggleSave}
                disabled={toggling === "save"}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={saved ? "Remove from saved" : "Save event"}
              >
                <Ionicons name={saved ? "heart" : "heart-outline"} size={26} color={saved ? colors.hot : colors.ink} />
              </Pressable>
            ) : null,
        }}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      >
        {flyer ? (
          <Image source={{ uri: flyer }} style={styles.flyer} contentFit="contain" transition={150} accessibilityLabel={`${event.title} flyer`} />
        ) : (
          <View style={[styles.cover, { backgroundColor: cat.color }]}>
            <Title size={30} style={{ color: colors.paper, textAlign: "center" }}>
              {event.title}
            </Title>
          </View>
        )}

        <View style={styles.body}>
          {cancelled ? (
            <Notice tone="danger">
              <Text style={{ fontFamily: fonts.semibold, color: colors.danger }}>This event was cancelled</Text>
              <Text style={{ color: colors.danger, marginTop: 4 }}>
                {event.cancelReason ? `${event.cancelReason} ` : ""}If you paid, your money is being refunded.
              </Text>
            </Notice>
          ) : ended ? (
            <Notice>This event has ended.</Notice>
          ) : null}

          <View style={{ gap: space.sm }}>
            <Badge label={cat.label} />
            <Title size={28}>{event.title}</Title>
          </View>

          <View style={{ gap: space.sm }}>
            <InfoRow icon="calendar-outline" text={`${eventDate(event.startsAt)}${event.endsAt ? ` – ${eventDate(event.endsAt)}` : ""}`} />
            <InfoRow icon="location-outline" text={event.venue} />
          </View>

          <Card style={styles.organizer}>
            <View style={{ flex: 1 }}>
              <Muted style={{ fontSize: 12 }}>Organized by</Muted>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{event.organizer.name}</Text>
            </View>
            {savedKnown ? (
              <Button
                title={following ? "Following" : "Follow"}
                variant={following ? "secondary" : "primary"}
                onPress={toggleFollow}
                loading={toggling === "follow"}
                style={{ minHeight: 40, paddingHorizontal: 14 }}
                accessibilityLabel={following ? `Unfollow ${event.organizer.name}` : `Follow ${event.organizer.name}`}
              />
            ) : null}
          </Card>
          {savedKnown && !following ? (
            <Muted style={{ fontSize: 13, marginTop: -space.sm }}>Follow to get an email when they publish a new event.</Muted>
          ) : null}

          {event.description ? (
            <View>
              <SectionTitle>About</SectionTitle>
              <Text style={{ lineHeight: 22 }}>{event.description}</Text>
            </View>
          ) : null}

          {canBuy ? (
            <View style={{ gap: space.sm }}>
              <SectionTitle>Tickets</SectionTitle>
              {event.ticketTypes.length === 0 ? <Muted>Tickets aren't on sale yet.</Muted> : null}
              {event.ticketTypes.map((t) => (
                <TicketOption key={t.id} ticket={t} selected={t.id === selected} onSelect={() => setSelected(t.id)} />
              ))}
              {event.maxPerUser < MAX_PER_ORDER ? (
                <Muted style={{ fontSize: 13 }}>Limit {event.maxPerUser} per person for this event.</Muted>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {canBuy && ticket && ticketsLeft(ticket) > 0 ? (
        <View style={styles.buyBar}>
          {buyError ? <Notice tone="danger">{buyError}</Notice> : null}
          <View style={styles.buyRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 18 }}>{ticket.priceKobo === 0 ? "Free" : naira(buyerPrice(ticket.priceKobo) * qty)}</Text>
              <Muted style={{ fontSize: 13 }}>
                {plural(qty, ticket.name + " ticket")}
                {ticket.priceKobo > 0 ? ` · incl. ${naira(ticketFee(ticket.priceKobo) * qty)} service fee` : ""}
              </Muted>
            </View>
            <QuantityPicker value={qty} max={maxQty} onChange={setQuantity} />
          </View>
          <Button title={ticket.priceKobo === 0 ? "Get tickets" : "Pay securely"} onPress={buy} loading={buying} />
          {ticket.priceKobo > 0 ? (
            <Muted style={{ fontSize: 12, textAlign: "center" }}>We hold your seats for 15 minutes while you pay.</Muted>
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function InfoRow({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string }) {
  return (
    <View style={{ flexDirection: "row", gap: space.sm, alignItems: "flex-start" }}>
      <Ionicons name={icon} size={18} color={colors.muted} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

function TicketOption({ ticket, selected, onSelect }: { ticket: TicketType; selected: boolean; onSelect: () => void }) {
  const left = ticketsLeft(ticket);
  const soldOut = left <= 0;
  return (
    <Pressable
      onPress={onSelect}
      disabled={soldOut}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: soldOut }}
      style={[styles.option, selected && styles.optionSelected, soldOut && { opacity: 0.55 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{ticket.name}</Text>
        <Muted style={{ fontSize: 13 }}>
          {soldOut ? "Sold out" : left <= 20 ? `Only ${left} left` : `${left} available`}
        </Muted>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 16 }}>{naira(ticket.priceKobo)}</Text>
        {ticket.priceKobo > 0 ? <Muted style={{ fontSize: 12 }}>+ {naira(ticketFee(ticket.priceKobo))} fee</Muted> : null}
      </View>
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={22}
        color={selected ? colors.brand : colors.line}
        style={{ marginLeft: space.sm }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flyer: { width: "100%", aspectRatio: 4 / 5, backgroundColor: colors.ink },
  cover: { width: "100%", aspectRatio: 4 / 3, alignItems: "center", justifyContent: "center", padding: space.xl },
  body: { padding: space.lg, gap: space.lg },
  organizer: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
  option: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
  },
  optionSelected: { borderColor: colors.brand, borderWidth: 2, padding: space.md - 1 },
  buyBar: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
    padding: space.lg,
    gap: space.md,
  },
  buyRow: { flexDirection: "row", alignItems: "center", gap: space.md },
});
