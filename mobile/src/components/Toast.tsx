import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Animated, Keyboard, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Action } from "../hooks/useAction";
import { colors, radius, space } from "../theme";
import { Text } from "./ui";

type Message = { id: number; text: string; bad: boolean };

let count = 0;
let showing: Message | null = null;
const watchers = new Set<() => void>();
const show = (message: Message | null) => {
  showing = message;
  watchers.forEach((w) => w());
};
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

/**
 * Says what an action did, or why it couldn't, over the bottom of the screen. For pages with long lists, where a message
 * at the top wouldn't be seen from further down. (Forms say it beside their button: see Messages.)
 */
export function Toast({ action: { said } }: { action: Action }) {
  const mine = useRef<Message | null>(null);
  useEffect(() => {
    const text = said.error ?? said.note;
    if (!text && showing !== mine.current) return; // what's showing is someone else's
    mine.current = text ? { id: ++count, text, bad: Boolean(said.error) } : null;
    show(mine.current);
  }, [said]);
  return null;
}

/** Where toasts appear, over every screen. Good news goes away by itself; a problem stays until it's tapped. */
export function ToastHost() {
  const message = useSyncExternalStore(watch, () => showing, () => null);
  return message ? <Shown key={message.id} message={message} /> : null;
}

function Shown({ message }: { message: Message }) {
  const { bottom } = useSafeAreaInsets();
  const rise = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Keyboard.dismiss(); // it would cover the message
    Animated.timing(rise, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    if (message.bad) return;
    const t = setTimeout(() => show(null), 5000);
    return () => clearTimeout(t);
  }, [message, rise]);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[styles.place, { bottom: bottom + space.lg, opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
    >
      <Pressable onPress={() => show(null)} style={styles.toast} accessibilityRole="button" accessibilityLabel={message.text} accessibilityHint="Closes this message">
        <Ionicons name={message.bad ? "alert-circle" : "checkmark-circle"} size={21} color={message.bad ? "#ff9a8a" : "#7fd6a0"} />
        <Text style={styles.text}>{message.text}</Text>
        <Ionicons name="close" size={18} color="rgba(255,255,255,0.65)" />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: space.lg, right: space.lg },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    boxShadow: "0px 6px 20px rgba(31,26,20,0.25)",
  },
  text: { flex: 1, color: colors.white, lineHeight: 21 },
});
