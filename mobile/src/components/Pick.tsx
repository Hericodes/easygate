import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { colors, fonts, radius, space } from "../theme";
import { Muted, Text } from "./ui";

/** One choice in a list: a radio button, or a tick box when several can be on. */
export function Pick({ title, body, on, onPress, many, disabled }: { title: string; body?: string; on: boolean; onPress: () => void; many?: boolean; disabled?: boolean }) {
  const icon = many ? (on ? "checkbox" : "square-outline") : on ? "radio-button-on" : "radio-button-off";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={many ? "checkbox" : "radio"}
      accessibilityState={many ? { checked: on, disabled } : { selected: on, disabled }}
      accessibilityLabel={body ? `${title}. ${body}` : title}
      style={[styles.row, on && { borderColor: colors.brand, backgroundColor: colors.brandSoft }, disabled && { opacity: 0.5 }]}
    >
      <Ionicons name={icon} size={21} color={on ? colors.brand : colors.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.medium, lineHeight: 21 }}>{title}</Text>
        {body ? <Muted style={{ fontSize: 13, lineHeight: 18 }}>{body}</Muted> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space.md,
    minHeight: 48,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
});
