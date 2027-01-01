import { Share } from "react-native";
import { API_URL } from "./config";
import { dateParts, lowestPrice, naira } from "./format";

/** Organizers type venues and titles freely: drop doubled spaces and trailing full stops. */
const tidy = (text: string) => text.replace(/\s+/g, " ").replace(/[\s.,;:·-]+$/, "").trim();

/** Opens the phone's share sheet with the same words as the website's Share button (web/src/lib/event-share.ts). */
export async function shareEvent(event: { title: string; slug: string; venue: string; startsAt: string; ticketTypes: readonly { priceKobo: number }[] }) {
  const d = dateParts(event.startsAt);
  const price = lowestPrice(event.ticketTypes);
  const message = [
    `*${tidy(event.title)}*`,
    `🗓 ${d.weekday}, ${d.day} ${d.month} · ${d.time}`,
    `📍 ${tidy(event.venue)}`,
    `🎟 ${price === 0 ? "Free entry" : `Tickets from ${naira(price)}`}`,
    "",
    `Get your ticket: ${API_URL}/events/${event.slug}`,
  ].join("\n");
  await Share.share({ message, title: event.title }).catch(() => undefined); // closing the sheet isn't an error
}
