import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Not an "l4e_" key: those are wiped on log out, and the intro shouldn't come back then. */
const SEEN_KEY = "look4event_intro_seen_v1";
/** The video's own background, so the screen around it matches exactly. */
export const INTRO_BACKGROUND = "#050507";
/** Never keep anyone behind the intro, even if the video stalls. */
const LONGEST_MS = 14_000;

const video = require("../../assets/intro.mp4");

/**
 * Whether to play the logo intro: only the first time the app is opened on this phone, and not for
 * people who turned on "reduce motion". "checking" while that's being read (a few milliseconds).
 */
export function useIntro() {
  const [state, setState] = useState<"checking" | "show" | "done">("checking");
  useEffect(() => {
    let live = true;
    (async () => {
      const [seen, reduceMotion] = await Promise.all([
        AsyncStorage.getItem(SEEN_KEY).catch(() => "1"),
        AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
      ]);
      if (!live) return;
      if (seen || reduceMotion) return setState("done");
      // Remembered straight away, so closing the app mid-intro doesn't replay it next time.
      void AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
      setState("show");
    })();
    return () => {
      live = false;
    };
  }, []);
  const finish = useCallback(() => setState("done"), []);
  return { state, finish };
}

/** The look4event logo intro: plays once, silently, over the app as it loads; tap Skip to leave early. */
export default function Intro({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(1)).current;
  const ending = useRef(false);

  const player = useVideoPlayer(video, (p) => {
    p.muted = true;
    p.audioMixingMode = "mixWithOthers"; // don't pause the person's music
    p.play();
  });

  const finish = useCallback(() => {
    if (ending.current) return;
    ending.current = true;
    Animated.timing(opacity, { toValue: 0, duration: 400, useNativeDriver: true }).start(() => onDone());
  }, [onDone, opacity]);

  useEventListener(player, "playToEnd", finish);
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") finish();
  });
  useEffect(() => {
    const timer = setTimeout(finish, LONGEST_MS);
    return () => clearTimeout(timer);
  }, [finish]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { opacity }]}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        allowsPictureInPicture={false}
        surfaceType="textureView"
        accessible
        accessibilityLabel="Look4Event: Find, Discover, Attend"
      />
      <Pressable
        onPress={finish}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Skip intro"
        style={[styles.skip, { top: insets.top + 12 }]}
      >
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: INTRO_BACKGROUND, zIndex: 100, elevation: 100 },
  skip: {
    position: "absolute",
    right: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },
  skipText: { color: "#ffffff", fontSize: 14, fontWeight: "600" },
});
