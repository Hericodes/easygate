import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { absoluteUrl } from "../lib/config";
import { isFestive } from "../lib/season";
import { categoryMeta, colors, fonts, radius, space } from "../theme";
import { SnowCap } from "./Festive";
import { Text, Title } from "./ui";

/** How far badges sit from a poster's top edge: below the snow in December. */
export const pinTop = () => (isFestive() ? 27 : 9);

/**
 * An event's poster: the whole flyer on a dark mat (words on flyers must never be cut off), or its name on the
 * colour of its type. `children` go on top (date, tags).
 */
export function Poster({
  title,
  category,
  imageUrl,
  size = "md",
  children,
  style,
}: {
  title: string;
  category: string;
  imageUrl: string | null;
  size?: "md" | "lg";
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const flyer = absoluteUrl(imageUrl);
  return (
    <View style={[styles.frame, isFestive() && styles.gold, !flyer && { backgroundColor: categoryMeta(category).color }, style]}>
      {flyer ? (
        <Image source={{ uri: flyer }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} recyclingKey={flyer} />
      ) : (
        <View style={[styles.cover, size === "lg" ? { padding: space.xl, paddingTop: 72 } : { padding: space.lg, paddingTop: 64 }]}>
          <Title size={size === "lg" ? 34 : 21} numberOfLines={4} style={{ color: colors.paper, fontFamily: fonts.displayRegular }}>
            {title}
          </Title>
          <Text style={[styles.mark, size === "lg" && { fontSize: 15 }]}>Look4Event</Text>
        </View>
      )}
      <SnowCap />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 4 / 5,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "rgba(31,26,20,0.1)",
    backgroundColor: colors.ink,
    overflow: "hidden",
  },
  gold: { borderColor: "rgba(206,160,70,0.7)" },
  cover: { flex: 1, justifyContent: "space-between" },
  mark: { color: colors.paper, opacity: 0.6, fontFamily: fonts.display, fontSize: 12 },
});
