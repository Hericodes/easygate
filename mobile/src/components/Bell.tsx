import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { plural } from "../lib/format";
import { useUnread } from "../lib/notifications";
import { colors, fonts, space } from "../theme";
import { Text } from "./ui";

/** The notifications bell in the tab headers, with how many are new. */
export function Bell() {
  const router = useRouter();
  const unread = useUnread();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${plural(unread, "new one")}` : "Notifications"}
      onPress={() => router.push("/notifications")}
      hitSlop={8}
      style={styles.button}
    >
      <Ionicons name="notifications-outline" size={24} color={colors.ink} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.count}>{unread > 9 ? "9+" : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: space.sm },
  badge: {
    position: "absolute",
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.hot,
  },
  count: { color: colors.white, fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
});
