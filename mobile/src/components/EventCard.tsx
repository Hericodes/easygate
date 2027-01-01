import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { availability, dateParts, goingCount, lowestPrice, naira, soonLabel } from "../lib/format";
import type { EventSummary } from "../lib/types";
import { categoryMeta, colors, fonts, radius } from "../theme";
import { pinTop, Poster } from "./Poster";
import { Text, Title } from "./ui";

/**
 * An event in a list, as on the website: the whole flyer with its date pinned on, one small tag when it matters
 * (sold out, few left, today), then the title, venue, price and how many are going. Fills its column.
 */
export function EventCard({ event }: { event: EventSummary }) {
  const [pressed, setPressed] = useState(false);
  const cat = categoryMeta(event.category);
  const d = dateParts(event.startsAt);
  const { left, soldOut, sellingFast } = availability(event.ticketTypes);
  const price = lowestPrice(event.ticketTypes);
  const going = goingCount(event.ticketTypes);
  const soon = soonLabel(event.startsAt);
  const tag = soldOut
    ? { text: "Sold out", color: colors.ink }
    : sellingFast
      ? { text: left <= 20 ? `Only ${left} left` : "Selling fast", color: colors.hot }
      : soon === "Today" || soon === "Tomorrow"
        ? { text: soon, color: colors.brand }
        : null;

  return (
    <Link href={{ pathname: "/event/[slug]", params: { slug: event.slug } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${event.title}, ${d.weekday} ${d.day} ${d.month}, ${d.time}, ${event.venue}, ${soldOut ? "sold out" : naira(price)}`}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        // One flat object: Link drops style arrays and functions on its child.
        style={StyleSheet.flatten([styles.card, pressed && { opacity: 0.85 }])}
      >
        <Poster title={event.title} category={event.category} imageUrl={event.imageUrl}>
          <View style={[styles.date, { top: pinTop() }]}>
            <Text style={styles.month}>{d.month}</Text>
            <Text style={styles.day}>{d.day}</Text>
          </View>
          {tag ? (
            <View style={[styles.tag, { top: pinTop(), backgroundColor: tag.color }]}>
              <Text style={styles.tagText}>{tag.text}</Text>
            </View>
          ) : null}
          {soldOut ? <View style={styles.fade} pointerEvents="none" /> : null}
        </Poster>
        <View style={styles.body}>
          <View style={styles.row}>
            <View style={[styles.dot, { backgroundColor: cat.color }]} />
            <Text style={styles.type} numberOfLines={1}>
              {cat.label} · {d.weekday} {d.time}
            </Text>
          </View>
          <Title size={17} numberOfLines={2} style={{ marginTop: 4 }}>
            {event.title}
          </Title>
          <View style={[styles.row, { marginTop: 3, gap: 3 }]}>
            <Ionicons name="location-outline" size={13} color={colors.muted} />
            <Text style={styles.venue} numberOfLines={1}>
              {event.venue}
            </Text>
          </View>
          <View style={styles.foot}>
            <View style={[styles.price, soldOut ? { backgroundColor: colors.sand } : price === 0 ? { backgroundColor: "#dfe9e2" } : null]}>
              <Text style={[styles.priceText, soldOut ? { color: colors.muted } : price === 0 ? { color: "#1e4d3a" } : null]}>
                {soldOut ? "Sold out" : price === 0 ? "Free" : `From ${naira(price)}`}
              </Text>
            </View>
            {going >= 5 && !soldOut ? (
              <View style={[styles.row, { gap: 2 }]}>
                <Ionicons name="flame" size={13} color={colors.hot} />
                <Text style={styles.going}>{going} going</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

/** Events two to a row (for short lists; Explore has its own long one). */
export function EventGrid({ events }: { events: EventSummary[] }) {
  const rows = [];
  for (let i = 0; i < events.length; i += 2) rows.push(events.slice(i, i + 2));
  return (
    <View style={{ gap: 26 }}>
      {rows.map((pair) => (
        <View key={pair[0].id} style={styles.pair}>
          {pair.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
          {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 14 },
  card: { flex: 1 },
  date: { position: "absolute", left: 8, width: 44, borderRadius: radius.sm, overflow: "hidden", backgroundColor: colors.paper, alignItems: "center" },
  month: {
    alignSelf: "stretch",
    textAlign: "center",
    backgroundColor: colors.brand,
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 9.5,
    lineHeight: 15,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  day: { fontFamily: fonts.display, fontSize: 18, lineHeight: 26 },
  tag: { position: "absolute", right: 8, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { color: colors.white, fontFamily: fonts.semibold, fontSize: 10.5 },
  fade: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(245,239,230,0.4)" },
  body: { flex: 1, paddingTop: 10, paddingHorizontal: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  type: { flexShrink: 1, color: colors.muted, fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 0.5, textTransform: "uppercase" },
  venue: { flex: 1, color: colors.muted, fontSize: 13 },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 4, marginTop: "auto", paddingTop: 10 },
  price: { borderRadius: radius.pill, backgroundColor: colors.ink, paddingHorizontal: 9, paddingVertical: 4 },
  priceText: { color: colors.page, fontFamily: fonts.semibold, fontSize: 12.5 },
  going: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11.5 },
});
