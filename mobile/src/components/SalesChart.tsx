import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { money, plural } from "../lib/format";
import type { SalesDay } from "../lib/organizer-types";
import { colors, fonts, space } from "../theme";
import { Muted, Text } from "./ui";

const HEIGHT = 140;
const AXIS = 30;

/** A round number for the top of the chart: 1, 2 or 5 and noughts, four steps up. */
function roundTop(most: number) {
  if (most <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(most));
  return ([1, 2, 5, 10].map((m) => m * power).find((step) => step * 4 >= most) ?? 10 * power) * 4;
}

/**
 * Tickets sold per day, as columns (the same as the website's chart). Tap a day to read it above the chart; the
 * table has every day.
 */
export function SalesChart({ days }: { days: SalesDay[] }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const top = roundTop(Math.max(...days.map((d) => d.tickets)));
  const slot = width / days.length;
  const bar = Math.max(2, Math.min(24, slot - 2)); // a little air between neighbours
  const every = Math.ceil(days.length / 5); // a few dates along the bottom, never crowded
  const day = picked === null ? null : days[picked];
  const total = days.reduce((n, d) => n + d.tickets, 0);
  const best = days.reduce((a, b) => (b.tickets > a.tickets ? b : a));

  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ fontFamily: fonts.medium, fontSize: 14 }} accessibilityLiveRegion="polite">
        {day ? `${day.label}: ${plural(day.tickets, "ticket")} · ${money(day.revenueKobo)}` : `${plural(total, "ticket")} in ${plural(days.length, "day")}`}
      </Text>
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: AXIS, height: HEIGHT }}>
          {[1, 0.5, 0].map((part) => (
            <Text key={part} style={[styles.axis, { top: (1 - part) * HEIGHT - 8 }]}>
              {(top * part).toLocaleString("en")}
            </Text>
          ))}
        </View>
        <Pressable
          style={{ flex: 1, height: HEIGHT }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => setPicked(Math.min(days.length - 1, Math.max(0, Math.floor(e.nativeEvent.locationX / slot))))}
          accessibilityRole="image"
          accessibilityLabel={`Tickets sold per day: ${plural(total, "ticket")} from ${days[0].label} to ${days[days.length - 1].label}. Best day ${best.label} with ${best.tickets}. The table below has every day.`}
        >
          {[1, 0.5, 0].map((part) => (
            <View key={part} style={[styles.line, { top: (1 - part) * HEIGHT }]} pointerEvents="none" />
          ))}
          {width > 0
            ? days.map((d, i) =>
                d.tickets > 0 ? (
                  <View
                    key={d.day}
                    pointerEvents="none"
                    style={[
                      styles.bar,
                      { left: slot * i + (slot - bar) / 2, width: bar, height: Math.max(2, (d.tickets / top) * HEIGHT), opacity: picked === null || picked === i ? 1 : 0.4 },
                    ]}
                  />
                ) : null,
              )
            : null}
        </Pressable>
      </View>
      <View style={{ height: 16, marginLeft: AXIS }}>
        {width > 0
          ? days.map((d, i) =>
              i % every === 0 ? (
                <Text key={d.day} style={[styles.date, { left: Math.min(width - 52, Math.max(0, slot * i + slot / 2 - 26)) }]}>
                  {d.label}
                </Text>
              ) : null,
            )
          : null}
      </View>
      <Pressable onPress={() => setTable(!table)} accessibilityRole="button" style={{ alignSelf: "flex-start", paddingVertical: 6 }}>
        <Text style={{ color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 14 }}>{table ? "Hide the table" : "Show as a table"}</Text>
      </Pressable>
      {table
        ? days
            .filter((d) => d.tickets > 0)
            .map((d) => (
              <View key={d.day} style={styles.row}>
                <Text style={{ flex: 1, fontSize: 14 }}>{d.label}</Text>
                <Muted>{plural(d.tickets, "ticket")}</Muted>
                <Text style={{ width: 96, textAlign: "right", fontSize: 14, fontFamily: fonts.medium }}>{money(d.revenueKobo)}</Text>
              </View>
            ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { position: "absolute", right: 6, color: colors.muted, fontSize: 11, lineHeight: 16 },
  line: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: colors.line },
  bar: { position: "absolute", bottom: 0, backgroundColor: colors.brand, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  date: { position: "absolute", width: 52, textAlign: "center", color: colors.muted, fontSize: 11, lineHeight: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
});
