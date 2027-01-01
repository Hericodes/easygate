import { Image } from "expo-image";
import { View } from "react-native";
import { absoluteUrl } from "../lib/config";
import { colors } from "../theme";
import { Title } from "./ui";

/** A profile photo, or the first letter of the name. */
export function Avatar({ name, url, size = 72 }: { name: string; url?: string | null; size?: number }) {
  const shape = { width: size, height: size, borderRadius: size / 2 };
  const photo = absoluteUrl(url);
  if (photo) return <Image source={{ uri: photo }} style={shape} contentFit="cover" />;
  return (
    <View style={[shape, { backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" }]}>
      <Title size={Math.round(size * 0.4)} style={{ color: colors.brandDark }}>
        {(name || "?").charAt(0).toUpperCase()}
      </Title>
    </View>
  );
}
