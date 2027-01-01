import Ionicons from "@expo/vector-icons/Ionicons";
import type { Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";
import { colors, fonts, radius, space } from "../theme";

/** A search field with a magnifying glass, and a cross to clear it. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  label = placeholder,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** What screen readers say. */
  label?: string;
  ref?: Ref<TextInputInstance>;
}) {
  return (
    <View style={styles.box}>
      <Ionicons name="search" size={18} color={colors.muted} />
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#a39a8c"
        style={styles.input}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={19} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minHeight: 46, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
});
