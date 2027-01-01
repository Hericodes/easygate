import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { endTime } from "../lib/format";
import { colors, fonts, radius } from "../theme";
import { Text } from "./ui";

/** A live "starts in" countdown, then "Happening now", then "This event has ended". */
export function Countdown({ startsAt, endsAt }: { startsAt: string; endsAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  const start = new Date(startsAt).getTime();
  const end = endTime({ startsAt, endsAt });
  const over = now >= end;
  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [over]);

  if (over) return <Pill text="This event has ended" />;
  if (now >= start) return <Pill text="Happening now" live />;

  let s = Math.floor((start - now) / 1000);
  const days = Math.floor(s / 86400);
  s -= days * 86400;
  const hours = Math.floor(s / 3600);
  s -= hours * 3600;
  const mins = Math.floor(s / 60);
  const units = [
    [days, "days"],
    [hours, "hrs"],
    [mins, "min"],
    [s - mins * 60, "sec"],
  ] as const;
  return (
    <View style={styles.row} accessible accessibilityRole="timer" accessibilityLabel={`Starts in ${days} days, ${hours} hours and ${mins} minutes`}>
      {units.map(([value, unit]) => (
        <View key={unit} style={styles.box}>
          <Text style={styles.value}>{String(value).padStart(2, "0")}</Text>
          <Text style={styles.unit}>{unit}</Text>
        </View>
      ))}
    </View>
  );
}

function Pill({ text, live }: { text: string; live?: boolean }) {
  return (
    <View style={styles.pill}>
      {live ? <LiveDot /> : null}
      <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>{text}</Text>
    </View>
  );
}

/** The red dot of something happening right now. */
export function LiveDot() {
  const ping = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(ping, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [ping]);
  return (
    <View style={styles.dot}>
      <Animated.View
        style={[
          styles.dot,
          StyleSheet.absoluteFill,
          { opacity: ping.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: ping.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  box: { minWidth: 58, alignItems: "center", backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: 6 },
  value: { fontFamily: fonts.displayRegular, fontSize: 23, lineHeight: 27, fontVariant: ["tabular-nums"] },
  unit: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase" },
  pill: { flexDirection: "row", alignItems: "center", gap: 9, alignSelf: "flex-start", backgroundColor: colors.sand, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#ef4444" },
});
