import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

const COLORS = ["#6d4aff", "#a63cf2", "#ff4fa3", "#ff8a3d", "#c6f432", "#38bdf8"];
const PER_SIDE = 38;
/** The website's burst runs 230 frames (about 4 seconds). Each piece's path is worked out once, at these frames. */
const FRAMES = 230;
const STEP = 15;
const STOPS = Array.from({ length: Math.floor(FRAMES / STEP) + 1 }, (_, i) => i * STEP);
const AT = STOPS.map((f) => f / FRAMES);

function makePiece(x: number, height: number, dir: 1 | -1) {
  const angle = -Math.PI / 2 + dir * (0.15 + Math.random() * 0.55);
  const speed = 15 + Math.random() * 12;
  let px = x;
  let py = height + 10;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let f = 0; f <= STOPS[STOPS.length - 1]; f++) {
    if (f % STEP === 0) {
      xs.push(px);
      ys.push(py);
    }
    vy = (vy + 0.3) * 0.965;
    vx *= 0.965;
    px += vx;
    py += vy;
  }
  return {
    xs,
    ys,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    turn: `${Math.round((Math.random() - 0.5) * 2400)}deg`,
    flip: `${Math.round(900 + Math.random() * 1200)}deg`,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  };
}

/** One burst of confetti from both bottom corners, as on the website. Skipped if the phone asks for less motion. */
export function Confetti() {
  const { width, height } = useWindowDimensions();
  const [state, setState] = useState<"waiting" | "on" | "over">("waiting");
  const t = useRef(new Animated.Value(0)).current;
  const pieces = useMemo(
    () => Array.from({ length: PER_SIDE * 2 }, (_, i) => (i % 2 ? makePiece(0, height, 1) : makePiece(width, height, -1))),
    // One burst: turning the phone doesn't start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    let gone = false;
    const burst = Animated.timing(t, { toValue: 1, duration: 3900, easing: Easing.linear, useNativeDriver: true });
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (gone || still) return;
        setState("on");
        burst.start(() => !gone && setState("over"));
      });
    return () => {
      gone = true;
      burst.stop();
    };
  }, [t]);

  if (state !== "on") return null;
  return (
    <View style={styles.sky} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            width: p.w,
            height: p.h,
            backgroundColor: p.color,
            opacity: t.interpolate({ inputRange: [0, 0.74, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: t.interpolate({ inputRange: AT, outputRange: p.xs, extrapolate: "clamp" }) },
              { translateY: t.interpolate({ inputRange: AT, outputRange: p.ys, extrapolate: "clamp" }) },
              { rotateZ: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", p.turn] }) },
              { rotateX: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", p.flip] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ sky: { ...StyleSheet.absoluteFill, overflow: "hidden", zIndex: 20, elevation: 20 } });
