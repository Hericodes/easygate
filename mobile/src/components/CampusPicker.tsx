import { ScrollView } from "react-native";
import { chooseCampus } from "../lib/campus";
import type { Campus } from "../lib/types";
import { space } from "../theme";
import { Chip } from "./ui";

/** Switch campus. Nothing to pick while Look4Event serves only one. */
export function CampusPicker({ campuses, current }: { campuses: Campus[]; current: string }) {
  if (campuses.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} accessibilityLabel="Choose a campus">
      {campuses.map((c) => (
        <Chip key={c.code} label={c.short} active={c.code === current} onPress={() => chooseCampus(c.code)} />
      ))}
    </ScrollView>
  );
}
