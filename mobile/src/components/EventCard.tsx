import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { absoluteUrl } from "../lib/config";
import { availability, dateParts, lowestPrice, naira, soonLabel } from "../lib/format";
import type { EventSummary } from "../lib/types";
import { categoryMeta, colors, fonts, radius, space } from "../theme";
import { Badge, Muted, Text, Title } from "./ui";

/** A poster-style event card: the flyer, then date, title, venue and the lowest price. */
export function EventCard({ event }: { event: EventSummary }) {
  const [pressed, setPressed] = useState(false);
  const cat = categoryMeta(event.category);
  const p = dateParts(event.startsAt);
  const { soldOut, sellingFast } = availability(event.ticketTypes);
  const from = lowestPrice(event.ticketTypes);
  const soon = soonLabel(event.startsAt);
  const flyer = absoluteUrl(event.imageUrl);
  const several = new Set(event.ticketTypes.map((t) => t.priceKobo)).size > 1;

  return (
    <Link href={{ pathname: "/event/[slug]", params: { slug: event.slug } }} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${event.title}, ${p.weekday} ${p.day} ${p.month} at ${event.venue}`}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        // One flat object: Link drops style arrays and functions on its child.
        style={StyleSheet.flatten([styles.card, pressed && { opacity: 0.9 }])}
      >
        {flyer ? (
          <Image source={{ uri: flyer }} style={styles.flyer} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.flyer, styles.cover, { backgroundColor: cat.color }]}>
            <Title size={24} style={{ color: colors.paper, textAlign: "center" }} numberOfLines={3}>
              {event.title}
            </Title>
          </View>
        )}
        <View style={styles.dateTag}>
          <Text style={styles.dateMonth}>{p.month}</Text>
          <Text style={styles.dateDay}>{p.day}</Text>
        </View>
        <View style={styles.body}>
          <View style={styles.tags}>
            <Badge label={cat.label} tone="info" />
            {soldOut ? <Badge label="Sold out" tone="danger" /> : sellingFast ? <Badge label="Selling fast" tone="hot" /> : null}
            {soon ? <Badge label={soon} tone="brand" /> : null}
          </View>
          <Title size={20} numberOfLines={2}>
            {event.title}
          </Title>
          <Muted numberOfLines={1}>
            {p.weekday}, {p.time} · {event.venue}
          </Muted>
          <Text style={styles.price}>{from === 0 ? "Free" : `${several ? "From " : ""}${naira(from)}`}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paper,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  flyer: { width: "100%", aspectRatio: 4 / 5, backgroundColor: colors.sand },
  cover: { alignItems: "center", justifyContent: "center", padding: space.xl },
  dateTag: {
    position: "absolute",
    top: space.md,
    left: space.md,
    backgroundColor: colors.paper,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
  },
  dateMonth: { fontFamily: fonts.semibold, fontSize: 11, textTransform: "uppercase", color: colors.hot },
  dateDay: { fontFamily: fonts.display, fontSize: 22, lineHeight: 24 },
  body: { padding: space.lg, gap: 6 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 2 },
  price: { fontFamily: fonts.bold, fontSize: 16, marginTop: 2 },
});
