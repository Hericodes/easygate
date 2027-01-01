import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";
import { authHeaders } from "./api";
import { API_URL } from "./config";
import { dateParts, lowestPrice, naira } from "./format";

export type ShareableEvent = { title: string; slug: string; venue: string; startsAt: string; ticketTypes: readonly { priceKobo: number }[] };

/** Organizers type venues and titles freely: drop doubled spaces and trailing full stops. */
const tidy = (text: string) => text.replace(/\s+/g, " ").replace(/[\s.,;:·-]+$/, "").trim();

export const eventLink = (slug: string) => `${API_URL}/events/${slug}`;

/** The same words as the website's Share button (web/src/lib/event-share.ts). */
function eventMessage(event: ShareableEvent) {
  const d = dateParts(event.startsAt);
  const price = lowestPrice(event.ticketTypes);
  return [
    `*${tidy(event.title)}*`,
    `🗓 ${d.weekday}, ${d.day} ${d.month} · ${d.time}`,
    `📍 ${tidy(event.venue)}`,
    `🎟 ${price === 0 ? "Free entry" : `Tickets from ${naira(price)}`}`,
    "",
    `Get your ticket: ${eventLink(event.slug)}`,
  ].join("\n");
}

/** Opens the phone's share sheet with some words (closing the sheet isn't an error). */
export const shareText = (message: string, title?: string) => Share.share({ message, title }).then(() => undefined, () => undefined);

export const shareEventLink = (event: ShareableEvent) => shareText(eventMessage(event), event.title);

export const copyText = (text: string) => Clipboard.setStringAsync(text);

/** Downloads a list of yours as a spreadsheet file and opens the phone's share sheet, to send it or save it. */
export async function shareCsv(path: string, fileName: string) {
  let file: File;
  try {
    file = await File.downloadFileAsync(`${API_URL}${path}`, new File(Paths.cache, fileName), { idempotent: true, headers: authHeaders() });
  } catch {
    throw new Error("Couldn't get the file. Check your internet connection and try again.");
  }
  await Sharing.shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: fileName });
}

/**
 * Sends the flyer itself as a picture. The phone's share sheet takes the picture or the words, not both, so the
 * details and link are copied first, ready to paste under the picture.
 */
export async function shareEventFlyer(event: ShareableEvent) {
  const picture = await File.downloadFileAsync(`${API_URL}/api/events/${encodeURIComponent(event.slug)}/flyer`, new File(Paths.cache, `${event.slug}.jpg`), {
    idempotent: true,
  });
  await copyText(eventMessage(event));
  await Sharing.shareAsync(picture.uri, { mimeType: "image/jpeg", UTI: "public.jpeg", dialogTitle: event.title });
}
