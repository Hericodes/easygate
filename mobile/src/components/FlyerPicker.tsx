import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useAction } from "../hooks/useAction";
import { absoluteUrl } from "../lib/config";
import { organizerApi } from "../lib/organizer-api";
import { colors, fonts, radius, space } from "../theme";
import { Button, Muted, Text } from "./ui";

const LONGEST_SIDE = 1600;

/** The event's flyer: pick a picture and it's shrunk and uploaded straight away. `onChange` gets its address ("" for none). */
export function FlyerPicker({ url, onChange, onBusy }: { url: string; onChange: (url: string) => void; onBusy: (busy: boolean) => void }) {
  const { busy, error, run } = useAction();
  const [local, setLocal] = useState<string | null>(null); // the picked picture, shown while it uploads

  const pick = () =>
    run("upload", async () => {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (picked.canceled) return;
      const { uri, width, height } = picked.assets[0];
      setLocal(uri);
      onBusy(true);
      try {
        const work = ImageManipulator.manipulate(uri);
        if (Math.max(width, height) > LONGEST_SIDE) work.resize(width >= height ? { width: LONGEST_SIDE, height: null } : { width: null, height: LONGEST_SIDE });
        const small = await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
        onChange((await organizerApi.uploadFlyer(small.uri)).url);
      } finally {
        setLocal(null);
        onBusy(false);
      }
    });

  const shown = local ?? absoluteUrl(url);
  return (
    <View style={{ flexDirection: "row", gap: space.lg }}>
      <Pressable
        onPress={() => void pick()}
        disabled={busy !== null}
        accessibilityRole="button"
        accessibilityLabel={shown ? "Change flyer" : "Upload flyer"}
        style={[styles.frame, !shown && styles.empty]}
      >
        {shown ? (
          <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} contentFit="contain" />
        ) : (
          <>
            <Ionicons name="image-outline" size={28} color={colors.brandDark} />
            <Text style={{ fontFamily: fonts.semibold, color: colors.brandDark, fontSize: 14 }}>Upload flyer</Text>
          </>
        )}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.white} />
            <Text style={{ color: colors.white, fontSize: 13 }}>Uploading…</Text>
          </View>
        ) : null}
      </Pressable>
      <View style={{ flex: 1, gap: space.sm, justifyContent: "center" }}>
        <Muted style={{ fontSize: 13, lineHeight: 18 }}>Portrait (4:5) looks best, e.g. 1080 × 1350. Large photos are shrunk for you, and students see the whole flyer.</Muted>
        {error ? <Text style={{ color: colors.danger, fontSize: 13 }}>{error}</Text> : null}
        <Button title={url ? "Change flyer" : "Choose a picture"} variant="secondary" onPress={() => void pick()} disabled={busy !== null} style={{ minHeight: 42 }} />
        {url && !busy ? <Button title="Remove" variant="ghost" onPress={() => onChange("")} style={{ minHeight: 36 }} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 128, aspectRatio: 4 / 5, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", gap: 6 },
  empty: { backgroundColor: colors.brandSoft, borderWidth: 2, borderStyle: "dashed", borderColor: "#d9b3fb" },
  busy: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(31,26,20,0.6)", alignItems: "center", justifyContent: "center", gap: 6 },
});
