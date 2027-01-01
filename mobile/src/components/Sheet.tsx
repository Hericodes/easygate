import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radius, space } from "../theme";
import { Muted, Text, Title } from "./ui";

/** A panel that slides up from the bottom. Tap outside it, or the cross, to close. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={styles.outside} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.panel, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={styles.head}>
            <Title size={20} style={{ flex: 1 }}>
              {title}
            </Title>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** One choice in a sheet or a menu: an icon, what it does, and a line about it. */
export function Choice({
  icon,
  title,
  body,
  onPress,
  busy,
  danger,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  body?: string;
  onPress: () => void;
  busy?: boolean;
  danger?: boolean;
}) {
  const color = danger ? colors.danger : colors.brandDark;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.choice, (pressed || busy) && { opacity: 0.6 }]}
    >
      <View style={[styles.icon, danger && { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.semibold, color: danger ? colors.danger : colors.ink }}>{title}</Text>
        {body ? <Muted style={{ fontSize: 13, lineHeight: 18 }}>{body}</Muted> : null}
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outside: { flex: 1, backgroundColor: "rgba(31,26,20,0.45)" },
  panel: { backgroundColor: colors.page, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.lg, maxHeight: "85%" },
  head: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: space.md },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space.md,
  },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
});
