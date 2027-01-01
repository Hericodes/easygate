import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { Countdown } from "../../components/Countdown";
import { Snowfall } from "../../components/Festive";
import { FindMyTicket } from "../../components/FindMyTicket";
import { GuestRegister } from "../../components/GuestRegister";
import { QuantityPicker } from "../../components/QuantityPicker";
import { ShareSheet } from "../../components/ShareSheet";
import { Button, Card, ErrorState, Loading, Muted, Notice, Text, Title, styles as uiStyles } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../lib/api";
import { rememberCheckout } from "../../lib/checkout";
import { absoluteUrl, API_URL, MAX_PER_ORDER } from "../../lib/config";
import { dateParts, hasEnded, naira, plural, ticketsLeft } from "../../lib/format";
import { buyerPrice, ticketFee } from "../../lib/pricing";
import { rememberShareLink, shareLinkFor } from "../../lib/share-links";
import type { OrderQuote, TicketType } from "../../lib/types";
import { categoryMeta, colors, fonts, radius, space } from "../../theme";

export default function EventScreen() {
  // A shared link can carry a promo code, a code-only event's access code, or which share link it was.
  const { slug = "", promo = "", code = "", ref = "" } = useLocalSearchParams<{ slug: string; promo?: string; code?: string; ref?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();
  // Show the whole flyer, but leave room for the title and date under it.
  const flyerHeight = Math.round(useWindowDimensions().height * 0.42);
  const { data, error, loading, refreshing, refresh, reload } = useApi(() => api.event(slug), [slug, user?.id]); // again after logging in
  const event = data?.event;

  const eventId = event?.id;
  useEffect(() => {
    if (ref && eventId) void rememberShareLink(eventId, ref);
  }, [ref, eventId]);

  // Whether you saved this event / follow its organizer comes with the event.
  const [saved, setSaved] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [bigFlyer, setBigFlyer] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<"save" | "follow" | null>(null);
  // An organizer's promo code: checked with the server, which then gives the price.
  const sentPromo = promo.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const [promoOpen, setPromoOpen] = useState(Boolean(sentPromo));
  const [promoInput, setPromoInput] = useState(sentPromo);
  const [promoCode, setPromoCode] = useState(sentPromo);
  const [promoTry, setPromoTry] = useState(0); // bumps on Apply, so the same code can be checked again
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);

  const ticket = event?.ticketTypes.find((t) => t.id === selected) ?? null;
  const maxQty = event && ticket ? Math.max(1, Math.min(MAX_PER_ORDER, event.maxPerUser, ticketsLeft(ticket))) : 1;
  const qty = Math.min(quantity, maxQty);
  const paidTicket = Boolean(ticket && ticket.priceKobo > 0);

  // Check the code again whenever the ticket type or quantity changes.
  useEffect(() => {
    if (!promoCode || !ticket || !paidTicket || !user) {
      setQuote(null);
      return;
    }
    let stale = false;
    setPromoBusy(true);
    setPromoError(null);
    api
      .quoteOrder(ticket.id, qty, promoCode)
      .then((q) => !stale && setQuote(q))
      .catch((err) => {
        if (stale) return;
        setQuote(null);
        setPromoError(errorMessage(err));
      })
      .finally(() => !stale && setPromoBusy(false));
    return () => {
      stale = true;
    };
  }, [promoCode, promoTry, ticket, qty, paidTicket, user]);

  useEffect(() => {
    if (!data) return;
    setSaved(data.saved);
    setFollowing(data.following);
    setFollowers(data.event.organizer.followers);
  }, [data]);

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
  const review = data.review;
  const isPrivate = event.access === "PRIVATE";
  const online = event.access !== "PUBLIC"; // guests register instead of buying tickets
  const canBuy = !cancelled && !ended && !review && !online;
  const o = event.organizer;
  const own = user?.id === event.organizerId;
  const start = dateParts(event.startsAt);
  const end = event.endsAt ? dateParts(event.endsAt) : null;
  const sameDay = end && end.day === start.day && end.month === start.month;
  const total = ticket ? (quote?.amountKobo ?? buyerPrice(ticket.priceKobo) * qty) : 0;

  const applyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return setPromoError("Enter a promo code");
    setPromoCode(code);
    setPromoTry((n) => n + 1);
  };

  const removePromo = () => {
    setPromoCode("");
    setPromoInput("");
    setQuote(null);
    setPromoError(null);
  };

  const toggleSave = async () => {
    if (!user) return router.push("/login");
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
    if (!user) return router.push("/login");
    setToggling("follow");
    try {
      const r = await api.follow(event.organizerId, !following);
      setFollowing(r.following);
      setFollowers(r.followers);
    } catch (err) {
      Alert.alert(following ? "Couldn't unfollow" : "Couldn't follow", errorMessage(err));
    } finally {
      setToggling(null);
    }
  };

  const buy = async () => {
    if (!user) return router.push("/login"); // and back here, ready to buy
    if (!ticket) return;
    setBuying(true);
    setBuyError(null);
    try {
      const { redirectUrl, reference } = await api.createOrder(ticket.id, qty, { promoCode: quote?.code, ref: await shareLinkFor(event.id) });
      if (ticket.priceKobo === 0) {
        if (router.canDismiss()) router.dismissAll();
        router.navigate({ pathname: "/tickets", params: { got: reference } });
        return;
      } else {
        const url = redirectUrl.startsWith("/") ? `${API_URL}${redirectUrl}` : redirectUrl;
        rememberCheckout(reference, url);
        router.push({ pathname: "/payment/[reference]", params: { reference } });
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
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
        <Stack.Screen
          options={{
            title: "",
            headerRight: () => (
              <View style={styles.headerButtons}>
                {isPrivate ? null : (
                  <Pressable onPress={() => setSharing(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Share event">
                    <Ionicons name="share-social-outline" size={24} color={colors.ink} />
                  </Pressable>
                )}
                {review || cancelled || isPrivate ? null : (
                  <Pressable
                    onPress={toggleSave}
                    disabled={toggling === "save"}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={saved ? "Remove from saved" : "Save event"}
                  >
                    <Ionicons name={saved ? "heart" : "heart-outline"} size={26} color={saved ? colors.hot : colors.ink} />
                  </Pressable>
                )}
              </View>
            ),
          }}
        />
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xl }} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
        >
          {flyer ? (
            <Pressable onPress={() => setBigFlyer(true)} accessibilityRole="imagebutton" accessibilityLabel={`${event.title} flyer. Opens full screen`}>
              <Image source={{ uri: flyer }} style={[styles.flyer, { height: flyerHeight }]} contentFit="contain" transition={150} />
              <View style={styles.viewFlyer}>
                <Ionicons name="expand-outline" size={13} color={colors.page} />
                <Text style={styles.viewFlyerText}>View flyer</Text>
              </View>
            </Pressable>
          ) : (
            <View style={[styles.cover, { backgroundColor: cat.color }]}>
              <Title size={30} style={{ color: colors.paper, textAlign: "center" }}>
                {event.title}
              </Title>
            </View>
          )}

          <View style={styles.body}>
            {isPrivate ? (
              <Notice>Private event. Only you can see this page. Guests open it through their invite link and register there.</Notice>
            ) : null}
            {review ? (
              <Notice tone="warning">
                {review.status === "REJECTED"
                  ? `Preview only. This event wasn't approved${review.note ? `: ${review.note}` : "."} Students can't see it.`
                  : review.status === "UNPAID"
                    ? "Preview only. Pay the hosting fee to send this event for review. Students can't see it yet."
                    : "Preview only. This event is waiting for admin review. Students can't see it or buy tickets yet."}
              </Notice>
            ) : null}
            {cancelled ? (
              <Notice tone="danger">
                <Text style={{ fontFamily: fonts.semibold, color: colors.danger }}>This event was cancelled</Text>
                <Text style={{ color: colors.danger, marginTop: 4 }}>
                  {event.cancelReason ? `${event.cancelReason} ` : ""}If you paid, your money is being refunded.
                </Text>
              </Notice>
            ) : null}

            <View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {event.access === "CODE" ? (
                  <>
                    <Ionicons name="key-outline" size={13} color={colors.brandDark} />
                    <Text style={[styles.eyebrow, { color: colors.brandDark }]}>Code needed ·</Text>
                  </>
                ) : null}
                <Text style={styles.eyebrow}>
                  {cat.label} · {start.weekday} {start.day} {start.month}
                </Text>
              </View>
              <Title size={32} style={{ marginTop: 6, fontFamily: fonts.displayRegular }}>
                {event.title}
              </Title>
            </View>

            {o.closed ? (
              <Muted>The organizer has closed their account.</Muted>
            ) : (
              <View style={styles.organizer}>
                <Pressable
                  style={styles.organizerLink}
                  onPress={() => router.push({ pathname: "/organizer/[id]", params: { id: event.organizerId } })}
                  accessibilityRole="link"
                  accessibilityLabel={`By ${o.name}${o.verified ? ", verified organizer" : ""}. See their page`}
                >
                  <Avatar name={o.name} url={o.avatarUrl} size={42} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.muted }}>
                      by <Text style={{ fontFamily: fonts.semibold }}>{o.name}</Text>
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      {o.verified ? (
                        <>
                          <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
                          <Text style={{ color: colors.accent, fontFamily: fonts.medium, fontSize: 13 }}>Verified</Text>
                        </>
                      ) : null}
                      {followers > 0 ? (
                        <Muted style={{ fontSize: 13 }}>
                          {o.verified ? "· " : ""}
                          {plural(followers, "follower")}
                        </Muted>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
                {own ? null : (
                  <Button
                    title={following ? "Following" : "Follow"}
                    variant={following ? "ghost" : "secondary"}
                    onPress={toggleFollow}
                    loading={toggling === "follow"}
                    style={{ minHeight: 38, paddingHorizontal: 14 }}
                    accessibilityLabel={following ? `Unfollow ${o.name}` : `Follow ${o.name}, to get an email about their new events`}
                  />
                )}
              </View>
            )}

            {data.canManage ? (
              <Button
                title={own ? "Manage this event" : "Open in the organizer's view"}
                variant="secondary"
                icon={<Ionicons name="settings-outline" size={18} color={colors.ink} />}
                onPress={() => router.push({ pathname: "/manage/[id]", params: { id: event.id } })}
              />
            ) : null}

            {cancelled ? null : <Countdown startsAt={event.startsAt} endsAt={event.endsAt} />}

            <View style={styles.facts}>
              <Fact
                icon="calendar-outline"
                label="When"
                title={`${start.weekday}, ${start.day} ${start.month} ${start.year}`}
                sub={end ? (sameDay ? `${start.time} – ${end.time}` : `${start.time} – ${end.weekday} ${end.day} ${end.month}, ${end.time}`) : `Starts at ${start.time}`}
              />
              <View style={styles.divider} />
              {online ? (
                <Fact icon="globe-outline" label="Where" title="Online" sub="Registered guests get the meeting link." />
              ) : (
                <Fact icon="location-outline" label="Where" title={event.venue} sub={event.campusName} />
              )}
            </View>

            {data.registration ? (
              <GuestRegister
                key={user?.id ?? "guest"}
                entry={{ slug: event.slug, code }}
                state={data.registration.state}
                ticketTypes={data.registration.ticketTypes}
                organizerName={o.name}
                needsAccount={event.guestsNeedAccount}
                onRegistered={refresh}
              />
            ) : isPrivate ? (
              <Card>
                <Title size={20}>Registration</Title>
                <Muted style={{ marginTop: 4 }}>Guests register through their invite link. You manage the links from the event's Access page.</Muted>
              </Card>
            ) : null}

            {canBuy ? (
              <View style={{ gap: space.sm }}>
                <Title size={22} style={{ marginBottom: 2 }}>
                  Tickets
                </Title>
                {event.ticketTypes.length === 0 ? <Muted>Tickets aren't on sale yet.</Muted> : null}
                {event.ticketTypes.map((t) => (
                  <TicketOption key={t.id} ticket={t} selected={t.id === selected} onSelect={() => setSelected(t.id)} />
                ))}
                {paidTicket && user ? (
                  quote ? (
                    <View style={styles.promoApplied}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.accent} />
                      <Text style={{ flex: 1, color: colors.accent, fontFamily: fonts.semibold }}>
                        {quote.code} applied ({quote.label})
                      </Text>
                      <Pressable onPress={removePromo} hitSlop={10} accessibilityRole="button">
                        <Text style={{ color: colors.accent, textDecorationLine: "underline", fontSize: 13 }}>Remove</Text>
                      </Pressable>
                    </View>
                  ) : promoOpen ? (
                    <View style={{ gap: 6 }}>
                      <View style={styles.buyRow}>
                        <TextInput
                          value={promoInput}
                          onChangeText={(t) => setPromoInput(t.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                          placeholder="Promo code"
                          placeholderTextColor="#a39a8c"
                          accessibilityLabel="Promo code"
                          autoCapitalize="characters"
                          autoCorrect={false}
                          autoFocus
                          maxLength={20}
                          returnKeyType="done"
                          onSubmitEditing={applyPromo}
                          style={[uiStyles.input, { flex: 1, minHeight: 44 }]}
                        />
                        <Button title="Apply" variant="secondary" onPress={applyPromo} loading={promoBusy} style={{ minHeight: 44 }} />
                      </View>
                      {promoError ? <Text style={{ color: colors.danger, fontSize: 13 }}>{promoError}</Text> : null}
                    </View>
                  ) : (
                    <Pressable onPress={() => setPromoOpen(true)} hitSlop={8} accessibilityRole="button" style={{ alignSelf: "flex-start" }}>
                      <Text style={{ color: colors.brandDark, fontFamily: fonts.semibold, textDecorationLine: "underline" }}>Have a promo code?</Text>
                    </Pressable>
                  )
                ) : null}
                {paidTicket ? <Muted style={{ fontSize: 13 }}>We hold your seats for 15 minutes while you pay.</Muted> : null}
                {event.maxPerUser < MAX_PER_ORDER ? (
                  <Muted style={{ fontSize: 13 }}>Limit {event.maxPerUser} per person for this event.</Muted>
                ) : null}
              </View>
            ) : null}

            {!review && !isPrivate ? <FindMyTicket key={`find-${user?.id ?? "guest"}`} slug={event.slug} online={online} mine={data.mine} /> : null}

            {event.description ? (
              <View>
                <Title size={22}>About this event</Title>
                <Text style={{ lineHeight: 23, marginTop: space.sm }}>{event.description}</Text>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {canBuy && ticket && ticketsLeft(ticket) > 0 ? (
          <View style={styles.buyBar}>
            {buyError ? <Notice tone="danger">{buyError}</Notice> : null}
            <View style={styles.buyRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 18 }}>{ticket.priceKobo === 0 ? "Free" : naira(total)}</Text>
                <Muted style={{ fontSize: 13 }}>
                  {plural(qty, ticket.name + " ticket")}
                  {quote && quote.discountKobo > 0 ? ` · ${naira(quote.discountKobo)} off` : ""}
                  {ticket.priceKobo > 0 ? ` · incl. ${naira(quote?.feeKobo ?? ticketFee(ticket.priceKobo) * qty)} service fee` : ""}
                </Muted>
              </View>
              <QuantityPicker value={qty} max={maxQty} onChange={setQuantity} />
            </View>
            <Button title={!user ? "Log in to get tickets" : ticket.priceKobo === 0 ? "Get tickets" : "Pay securely"} onPress={buy} loading={buying} disabled={promoBusy} />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <Snowfall />
      <ShareSheet event={event} open={sharing} onClose={() => setSharing(false)} />
      {flyer ? (
        <Modal visible={bigFlyer} animationType="fade" onRequestClose={() => setBigFlyer(false)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={styles.bigFlyer} onPress={() => setBigFlyer(false)} accessibilityRole="button" accessibilityLabel="Close flyer">
            <Image source={{ uri: flyer }} style={{ flex: 1 }} contentFit="contain" />
            <Text style={styles.bigFlyerHint}>Tap anywhere to close</Text>
          </Pressable>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

function Fact({ icon, label, title, sub }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; title: string; sub: string }) {
  return (
    <View style={{ flexDirection: "row", gap: space.lg, paddingVertical: 14 }}>
      <Ionicons name={icon} size={21} color={colors.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.eyebrow}>{label}</Text>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{title}</Text>
        <Muted>{sub}</Muted>
      </View>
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
  headerButtons: { flexDirection: "row", alignItems: "center", gap: space.lg, paddingRight: Platform.OS === "ios" ? 0 : space.sm },
  eyebrow: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.2, textTransform: "uppercase" },
  bigFlyer: { flex: 1, backgroundColor: colors.ink, paddingVertical: 48 },
  bigFlyerHint: { color: colors.sand, textAlign: "center", fontSize: 13, marginTop: space.md },
  flyer: { width: "100%", backgroundColor: colors.ink },
  cover: { width: "100%", aspectRatio: 4 / 3, alignItems: "center", justifyContent: "center", padding: space.xl },
  body: { padding: space.lg, gap: space.lg },
  organizer: { flexDirection: "row", alignItems: "center", gap: space.md },
  organizerLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.md },
  facts: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  divider: { height: 1, backgroundColor: colors.line },
  viewFlyer: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: "rgba(31,26,20,0.8)",
    borderWidth: 1,
    borderColor: "rgba(245,239,230,0.25)",
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  viewFlyerText: { color: colors.page, fontFamily: fonts.semibold, fontSize: 12 },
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
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.md,
  },
  buyRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  promoApplied: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
