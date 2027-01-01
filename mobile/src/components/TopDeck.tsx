import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { dateParts, lowestPrice, naira } from "../lib/format";
import type { HomePage } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";
import { pinTop, Poster } from "./Poster";
import { Text, Title } from "./ui";

type DeckEvent = HomePage["top"][number];

const ROTATE_MS = 5000;

/** Where each card sits: in front, peeking out on the right, peeking out on the left. */
const SLOTS = [
  { x: 0, rotate: 0, scale: 1, opacity: 1 },
  { x: 0.13, rotate: 6, scale: 0.9, opacity: 0.9 },
  { x: -0.13, rotate: -6, scale: 0.86, opacity: 0.8 },
];

/**
 * The week's most popular events as a stack of flyers that turns by itself every few seconds. Swipe or tap the bars
 * to move; it waits while it's touched, and stays still for people who ask for less motion.
 */
export function TopDeck({ events }: { events: DeckEvent[] }) {
  const router = useRouter();
  const focused = useIsFocused();
  const still = useReducedMotion();
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const n = events.length;
  const at = active % n; // fewer events after a refresh
  const width = Math.min(340, useWindowDimensions().width - 84);

  useEffect(() => {
    if (held || still || !focused || n < 2) return;
    const t = setTimeout(() => setActive((at + 1) % n), ROTATE_MS);
    return () => clearTimeout(t);
  }, [at, focused, held, n, still]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        // Only sideways moves, so the page still scrolls up and down.
        onMoveShouldSetPanResponder: (_, g) => n > 1 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => setHeld(true),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > 40) setActive((a) => ((a % n) + (g.dx < 0 ? 1 : n - 1)) % n);
          setHeld(false);
        },
        onPanResponderTerminate: () => setHeld(false),
      }),
    [n],
  );

  const open = (e: DeckEvent) => router.push({ pathname: "/event/[slug]", params: { slug: e.slug } });
  const e = events[at];
  const d = dateParts(e.startsAt);
  const price = lowestPrice(e.ticketTypes);

  return (
    <View style={{ width, alignSelf: "center" }}>
      {/* Harmattan sun behind the stack. */}
      <View style={styles.sun} />
      <View style={{ width, height: width * 1.25 }} {...swipe.panHandlers}>
        {events.map((ev, i) => {
          const slot = (i - at + n) % n;
          return (
            <DeckCard key={ev.id} slot={Math.min(slot, 2)} width={width} still={still}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => (slot === 0 ? open(ev) : setActive(i))}
                accessibilityRole="link"
                accessibilityLabel={`Number ${i + 1}: ${ev.title}`}
                accessibilityElementsHidden={slot !== 0}
                importantForAccessibility={slot === 0 ? "yes" : "no-hide-descendants"}
              >
                <Poster title={ev.title} category={ev.category} imageUrl={ev.imageUrl} size="lg">
                  <View style={[styles.pin, { top: pinTop() + 3 }]}>
                    <Text style={styles.pinText}>
                      #{i + 1} {ev.thisWeek ? "this week" : "coming up"}
                    </Text>
                  </View>
                  {ev.going >= 3 ? (
                    <View style={styles.going}>
                      <Ionicons name="flame" size={13} color="#f0a35e" />
                      <Text style={styles.goingText}>{ev.going} going</Text>
                    </View>
                  ) : null}
                </Poster>
              </Pressable>
            </DeckCard>
          );
        })}
      </View>

      <View style={styles.label}>
        <Pressable style={{ flex: 1 }} onPress={() => open(e)} accessibilityRole="link">
          <Text style={styles.when}>
            {d.weekday} {d.day} {d.month} · {d.time}
          </Text>
          <Title size={20} numberOfLines={1} style={{ marginTop: 3 }}>
            {e.title}
          </Title>
          <Text style={{ color: colors.muted, fontSize: 14 }} numberOfLines={1}>
            {e.venue}
          </Text>
        </Pressable>
        <Pressable style={styles.price} onPress={() => open(e)} accessibilityRole="button" accessibilityLabel={`${naira(price)}. See ${e.title}`}>
          <Text style={{ color: colors.page, fontFamily: fonts.semibold, fontSize: 14 }}>{naira(price)}</Text>
          <Ionicons name="arrow-forward" size={15} color={colors.page} />
        </Pressable>
      </View>

      {n > 1 ? (
        <View style={styles.bars}>
          {events.map((ev, i) => (
            <Pressable
              key={ev.id}
              style={{ flex: 1, paddingVertical: 10 }}
              onPress={() => setActive(i)}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === at }}
              accessibilityLabel={`Number ${i + 1}: ${ev.title}`}
            >
              <View style={styles.bar}>{i === at ? <Progress key={`${at}-${held}-${focused}`} run={!still && !held && focused} /> : null}</View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function DeckCard({ slot, width, still, children }: { slot: number; width: number; still: boolean; children: React.ReactNode }) {
  const spot = SLOTS[slot];
  const v = useRef({
    x: new Animated.Value(spot.x),
    rotate: new Animated.Value(spot.rotate),
    scale: new Animated.Value(spot.scale),
    opacity: new Animated.Value(spot.opacity),
  }).current;
  useEffect(() => {
    const to = SLOTS[slot];
    const move = Animated.parallel(
      (Object.keys(v) as (keyof typeof v)[]).map((k) =>
        Animated.timing(v[k], { toValue: to[k], duration: still ? 0 : 700, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }),
      ),
    );
    move.start();
    return () => move.stop();
  }, [slot, still, v]);
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 3 - slot,
          opacity: v.opacity,
          transform: [
            { translateX: v.x.interpolate({ inputRange: [-1, 1], outputRange: [-width, width] }) },
            { rotate: v.rotate.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) },
            { scale: v.scale },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** The bar that fills up until the next flyer. Full when nothing is moving. */
function Progress({ run }: { run: boolean }) {
  const grow = useRef(new Animated.Value(run ? 0 : 1)).current;
  useEffect(() => {
    if (!run) return;
    const a = Animated.timing(grow, { toValue: 1, duration: ROTATE_MS, easing: Easing.linear, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [grow, run]);
  return <Animated.View style={[styles.fill, { transformOrigin: "left", transform: [{ scaleX: grow }] }]} />;
}

const styles = StyleSheet.create({
  sun: { position: "absolute", right: -30, top: -30, width: 176, height: 176, borderRadius: 88, backgroundColor: "#ead3ad" },
  pin: { position: "absolute", left: 12, borderRadius: radius.pill, backgroundColor: colors.paper, paddingHorizontal: 10, paddingVertical: 4 },
  pinText: { fontFamily: fonts.bold, fontSize: 11 },
  going: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: "rgba(31,26,20,0.8)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  goingText: { color: colors.page, fontFamily: fonts.semibold, fontSize: 11 },
  label: { flexDirection: "row", alignItems: "flex-start", gap: space.lg, marginTop: 22 },
  when: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, textTransform: "uppercase" },
  price: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.ink, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 9, marginTop: 4 },
  bars: { flexDirection: "row", gap: 8, marginTop: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden" },
  fill: { ...StyleSheet.absoluteFill, borderRadius: 3, backgroundColor: colors.brand },
});
