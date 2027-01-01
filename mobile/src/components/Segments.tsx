import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { colors, fonts, radius } from "../theme";
import { Text } from "./ui";

/** A row of choices in one pill, like the website's tabs (Upcoming · Past · Transactions). */
export function Segments<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View style={styles.bar} accessibilityRole="tablist">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => onChange(o.value)}
              style={[styles.item, on && { backgroundColor: colors.brand }]}
              accessibilityRole="tab"
              accessibilityLabel={o.count ? `${o.label}, ${o.count}` : o.label}
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.label, on && { color: colors.white }]}>{o.label}</Text>
              {o.count ? (
                <View style={[styles.count, on && { backgroundColor: "rgba(255,255,255,0.25)" }]}>
                  <Text style={[styles.countText, on && { color: colors.white }]}>{o.count}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", flexGrow: 1, gap: 4, padding: 4, borderRadius: radius.pill, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line },
  item: { flexGrow: 1, minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: 13 },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandSoft },
  countText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.brandDark },
});
