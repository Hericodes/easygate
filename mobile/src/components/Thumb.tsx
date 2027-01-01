import { Image } from "expo-image";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { absoluteUrl } from "../lib/config";
import { categoryMeta, colors, fonts, radius } from "../theme";
import { Text } from "./ui";

/** A small picture of an event: its flyer (cropped to fit), or its name on the colour of its type. */
export function Thumb({ title, category, imageUrl, style }: { title: string; category: string; imageUrl?: string | null; style?: StyleProp<ViewStyle> }) {
  const flyer = absoluteUrl(imageUrl);
  return (
    <View style={[styles.frame, !flyer && { backgroundColor: categoryMeta(category).color }, style]}>
      {flyer ? (
        <Image source={{ uri: flyer }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={flyer} />
      ) : (
        <Text style={styles.name} numberOfLines={5}>
          {title}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 96, borderRadius: radius.sm, overflow: "hidden", backgroundColor: colors.ink },
  name: { color: "#fbf3e6", fontFamily: fonts.displayRegular, fontSize: 12, lineHeight: 15, padding: 8 },
});
