import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { dateParts } from "../lib/format";
import type { EventSummary } from "../lib/types";
import { colors, fonts } from "../theme";
import { Text } from "./ui";

const GOLD = "#e8c99b";
/** Screen points per second. */
const SPEED = 36;

/** A slow strip of what's coming up. Tap a name to open it. It can be scrolled by hand when motion is turned down. */
export function Ticker({ events }: { events: EventSummary[] }) {
  const router = useRouter();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const [length, setLength] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!length || still || !focused) return;
    slide.setValue(0);
    const loop = Animated.loop(Animated.timing(slide, { toValue: -length, duration: (length / SPEED) * 1000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [focused, length, slide, still]);

  const items = events.map((e) => {
    const d = dateParts(e.startsAt);
    return (
      <Pressable key={e.id} style={styles.item} onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: e.slug } })} accessibilityRole="link">
        <Text style={styles.date}>
          {d.weekday} {d.day} {d.month}
        </Text>
        <Text style={styles.title}>{e.title}</Text>
        <Text style={{ color: GOLD }}>✦</Text>
      </Pressable>
    );
  });

  return (
    <View style={styles.strip} accessibilityLabel="Coming up">
      {still ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {items}
        </ScrollView>
      ) : (
        <Animated.View style={[styles.track, { transform: [{ translateX: slide }] }]}>
          <View style={styles.track} onLayout={(e) => setLength(Math.round(e.nativeEvent.layout.width))}>
            {items}
          </View>
          {/* The same again, so the strip never shows a gap. */}
          <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {items}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { marginHorizontal: -24, backgroundColor: "#201a14", paddingVertical: 13, transform: [{ rotate: "-1deg" }], overflow: "hidden" },
  track: { flexDirection: "row", alignSelf: "flex-start" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20 },
  date: { color: GOLD, fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.4, textTransform: "uppercase" },
  title: { color: colors.page, fontFamily: fonts.displayItalic, fontSize: 18 },
});
