import { dateParts, lowestPrice, naira } from "./format";

/** What an event's share texts are made from. */
export type ShareableEvent = {
  title: string;
  venue: string;
  startsAt: Date | string;
  ticketTypes: readonly { priceKobo: number }[];
};

/** Organizers type venues and titles freely: drop doubled spaces and trailing full stops (no "AGO IWOYE.." in previews). */
const tidy = (text: string) => text.replace(/\s+/g, " ").replace(/[\s.,;:·-]+$/, "").trim();

export function shareWhen(event: ShareableEvent) {
  const d = dateParts(event.startsAt);
  return `${d.weekday}, ${d.day} ${d.month} · ${d.time}`;
}

export function sharePrice(event: ShareableEvent) {
  const price = lowestPrice(event.ticketTypes);
  return price === 0 ? "Free entry" : `Tickets from ${naira(price)}`;
}

/** The line under the title in link previews (WhatsApp shows about two lines of it). */
export function shareDescription(event: ShareableEvent) {
  return `${shareWhen(event)} · ${tidy(event.venue)} · ${sharePrice(event)}`;
}

/**
 * The caption sent with the flyer from the Share button, one fact per line so it reads at a glance.
 * *Bold* is WhatsApp's own formatting. The link is added by the button (it keeps any referral code).
 */
export function shareCaption(event: ShareableEvent) {
  return [`*${tidy(event.title)}*`, `🗓 ${shareWhen(event)}`, `📍 ${tidy(event.venue)}`, `🎟 ${sharePrice(event)}`].join("\n");
}
