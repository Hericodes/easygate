import { StyleSheet, View } from "react-native";
import { colors } from "../theme";

/** How much of something is filled, e.g. tickets sold out of all of them. */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${label}: ${percent}%`} accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 7, borderRadius: 4, backgroundColor: colors.sand, overflow: "hidden" },
  fill: { height: 7, borderRadius: 4, backgroundColor: colors.brand },
});
