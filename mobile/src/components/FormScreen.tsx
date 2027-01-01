import { useHeaderHeight } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, space } from "../theme";

type Props = {
  children: ReactNode;
  safeTop?: boolean;
  /** Pull down to load again (what useApi returns). */
  pull?: { refreshing: boolean; refresh: () => Promise<void> };
};

/** A scrolling page for forms that moves out of the way of the keyboard. */
export function FormScreen({ children, safeTop = false, pull }: Props) {
  const headerHeight = useHeaderHeight();
  return (
    <SafeAreaView style={styles.fill} edges={safeTop ? ["top", "bottom"] : ["bottom"]}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding" keyboardVerticalOffset={headerHeight}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={pull ? <RefreshControl refreshing={pull.refreshing} onRefresh={pull.refresh} tintColor={colors.brand} /> : undefined}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.page },
  content: { padding: space.xl, gap: space.lg, flexGrow: 1 },
});
