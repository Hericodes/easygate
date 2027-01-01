import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, type Href } from "expo-router";
import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colors, fonts, radius, space } from "../theme";
import { Muted, Text } from "./ui";

/** A card of rows that open other screens, with lines between them. Rows that don't apply can be null. */
export function Menu({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <View style={styles.card}>
      {rows.map((row, i) => (
        <View key={i} style={i > 0 && styles.line}>
          {row}
        </View>
      ))}
    </View>
  );
}

type RowProps = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  sub?: string;
  /** How many need attention. */
  badge?: number;
  danger?: boolean;
} & ({ href: Href; onPress?: undefined } | { href?: undefined; onPress: () => void });

export function MenuRow({ icon, title, sub, badge, danger, href, onPress }: RowProps) {
  const color = danger ? colors.danger : colors.ink;
  const body = (
    <>
      <View style={[styles.icon, danger && { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name={icon} size={19} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.semibold, color }}>{title}</Text>
        {sub ? <Muted style={{ fontSize: 13, lineHeight: 18 }}>{sub}</Muted> : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </>
  );
  const label = [title, sub, badge ? `${badge} new` : ""].filter(Boolean).join(", ");
  if (!href) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
        {body}
      </Pressable>
    );
  }
  return (
    <Link href={href} asChild>
      <Pressable style={styles.row} accessibilityRole="link" accessibilityLabel={label}>
        {body}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, overflow: "hidden" },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  icon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.sand, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: colors.hot },
  badgeText: { color: colors.white, fontFamily: fonts.bold, fontSize: 12, lineHeight: 15 },
});
