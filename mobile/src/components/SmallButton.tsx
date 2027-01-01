import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { colors, fonts, radius } from "../theme";
import { Text } from "./ui";

/** A small button for one thing in a list (Copy, Resend, Delete…). `doneTitle` shows for a moment after it worked. */
export function SmallButton({
  title,
  icon,
  onPress,
  doneTitle,
  danger,
  disabled,
  label,
}: {
  title: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => unknown;
  doneTitle?: string;
  danger?: boolean;
  disabled?: boolean;
  /** What screen readers say, when the title alone isn't clear. */
  label?: string;
}) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = async () => {
    await onPress();
    if (!doneTitle) return;
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1800);
  };

  const color = danger ? colors.danger : done ? colors.accent : colors.ink;
  return (
    <Pressable
      onPress={() => void press()}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={({ pressed }) => [styles.button, (pressed || disabled) && { opacity: 0.5 }]}
    >
      {done ? <Ionicons name="checkmark" size={16} color={color} /> : icon ? <Ionicons name={icon} size={16} color={color} /> : null}
      <Text style={[styles.text, { color }]}>{done ? doneTitle : title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.page,
  },
  text: { fontFamily: fonts.medium, fontSize: 14 },
});
