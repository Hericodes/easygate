import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { colors, fonts, radius } from "../theme";
import { Text } from "./ui";

/** − 2 + stepper. */
export function QuantityPicker({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const step = (d: number) => onChange(Math.min(max, Math.max(1, value + d)));
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={`Quantity ${value}`}>
      <StepButton icon="remove" label="One fewer" disabled={value <= 1} onPress={() => step(-1)} />
      <Text style={styles.value}>{value}</Text>
      <StepButton icon="add" label="One more" disabled={value >= max} onPress={() => step(1)} />
    </View>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: "add" | "remove"; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[styles.button, disabled && { opacity: 0.35 }]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  button: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  value: { fontFamily: fonts.bold, fontSize: 18, minWidth: 22, textAlign: "center" },
});
