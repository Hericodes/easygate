import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { isFestive } from "../lib/season";

/**
 * Detty December decorations, as on the website: snow and holly on flyers, gold glints around the search box, and
 * falling snow. Decoration only: hidden from screen readers and never in the way of a tap.
 */

/** Snow piled on a flyer's top edge, with a sprig of holly. Put it inside the flyer's frame. */
export function SnowCap() {
  if (!isFestive()) return null;
  return (
    <View style={styles.cap} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={require("../../assets/season/snowcap.png")} style={styles.snow} contentFit="fill" />
      <Image source={require("../../assets/season/holly.png")} style={styles.holly} contentFit="contain" />
    </View>
  );
}

type Spot = { x: number; y: number; size: number };

/** Gold glints that twinkle around something. `spots` are in % of the parent. */
export function Sparkles({ spots }: { spots: Spot[] }) {
  const still = useReducedMotion();
  if (!isFestive()) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {spots.map((s, i) => (
        <Sparkle key={i} spot={s} index={i} still={still} />
      ))}
    </View>
  );
}

function Sparkle({ spot, index, still }: { spot: Spot; index: number; still: boolean }) {
  const shine = useRef(new Animated.Value(1)).current;
  const focused = useIsFocused();
  useEffect(() => {
    if (still || !focused) return;
    const half = { duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true };
    const loop = Animated.loop(Animated.sequence([Animated.timing(shine, { toValue: 0, ...half }), Animated.timing(shine, { toValue: 1, ...half })]));
    const start = setTimeout(() => loop.start(), index * 500); // so they don't all blink together
    return () => {
      clearTimeout(start);
      loop.stop();
    };
  }, [focused, index, shine, still]);
  const size = spot.size * 1.5; // the picture has room around it for the glow
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: `${spot.x}%`,
        top: `${spot.y}%`,
        width: size,
        height: size,
        opacity: shine.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }),
        transform: [{ scale: shine.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }}
    >
      <Image source={require("../../assets/season/sparkle.png")} style={{ flex: 1 }} contentFit="contain" />
    </Animated.View>
  );
}

const FLAKES = [require("../../assets/season/flake1.png"), require("../../assets/season/flake2.png"), require("../../assets/season/flake3.png")];

/** Falling snow over the whole screen, while it's the one being looked at. */
export function Snowfall() {
  const still = useReducedMotion();
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const flakes = useMemo(
    () =>
      Array.from({ length: 26 }, () => {
        const roll = Math.random();
        const near = roll > 0.92; // a few big, soft ones close to the eye
        const far = roll < 0.5;
        const size = near ? 26 + Math.random() * 18 : far ? 4 + Math.random() * 3 : 7 + Math.random() * 6;
        return {
          size,
          source: near ? FLAKES[2] : FLAKES[Math.random() < 0.5 ? 0 : 1],
          x: Math.random() * width,
          sway: (near ? 24 : 8 + Math.random() * 16) * (Math.random() < 0.5 ? -1 : 1),
          duration: ((height + size * 2) / (near ? 90 + Math.random() * 40 : far ? 22 + Math.random() * 14 : 42 + Math.random() * 26)) * 1000,
          start: Math.random(),
          opacity: near ? 0.45 : far ? 0.7 : 0.95,
        };
      }),
    [width, height],
  );
  if (!isFestive() || still || !focused) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {flakes.map((f, i) => (
        <Flake key={i} {...f} height={height} />
      ))}
    </View>
  );
}

type FlakeProps = { size: number; source: number; x: number; sway: number; duration: number; start: number; opacity: number; height: number };

function Flake({ size, source, x, sway, duration, start, opacity, height }: FlakeProps) {
  const fall = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(fall, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [duration, fall]);
  // Each flake starts somewhere different on its way down.
  const at = useMemo(() => Animated.modulo(Animated.add(fall, start), 1), [fall, start]);
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: x,
        top: 0,
        width: size,
        height: size,
        opacity,
        transform: [
          { translateY: at.interpolate({ inputRange: [0, 1], outputRange: [-size, height] }) },
          { translateX: at.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] }) },
        ],
      }}
    >
      <Image source={source} style={{ flex: 1 }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cap: { position: "absolute", top: 0, left: 0, right: 0, height: 36 },
  snow: { position: "absolute", top: 0, left: 0, right: 0, height: 26 },
  holly: { position: "absolute", top: 6, alignSelf: "center", left: "50%", marginLeft: -23, width: 46, height: 29 },
});
