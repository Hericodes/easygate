import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { colors, fonts, radius, space } from "../theme";
import { Muted, Text, Title } from "./ui";

export type StatItem = { label: string; value: string; note?: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; tone?: "warning" | "danger" };

/** Headline numbers, two to a row (a last one on its own takes the whole row). */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <View style={styles.grid}>
      {items.map((s) => (
        <View key={s.label} style={styles.tile} accessible accessibilityLabel={`${s.label}: ${s.value}${s.note ? `, ${s.note}` : ""}`}>
          <View style={styles.head}>
            <Text style={styles.label} numberOfLines={2}>
              {s.label}
            </Text>
            {s.icon ? <Ionicons name={s.icon} size={17} color={colors.muted} /> : null}
          </View>
          <Title
            size={25}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ fontFamily: fonts.displayRegular, color: s.tone === "danger" ? colors.danger : s.tone === "warning" ? colors.warning : colors.ink }}
          >
            {s.value}
          </Title>
          {s.note ? <Muted style={{ fontSize: 12, lineHeight: 16 }}>{s.note}</Muted> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  tile: {
    flexGrow: 1,
    flexBasis: "45%",
    gap: 4,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: 14,
  },
  head: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  label: { flex: 1, color: colors.muted, fontFamily: fonts.medium, fontSize: 13 },
});
