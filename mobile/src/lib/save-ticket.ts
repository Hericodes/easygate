import { File, Paths } from "expo-file-system";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import { authHeaders } from "./api";
import { API_URL } from "./config";

/** Puts a picture of the ticket (with its QR code) in the phone's photos, so it opens at the gate with no signal. */
export async function saveTicketPicture(code: string) {
  const { granted } = await requestPermissionsAsync(true); // only to add a picture, never to look at the others
  if (!granted) throw new Error("Look4Event can't save to your photos. Allow it in your phone's settings, then try again.");
  let picture: File;
  try {
    picture = await File.downloadFileAsync(`${API_URL}/api/tickets/${encodeURIComponent(code)}/image`, new File(Paths.cache, `Look4Event-${code}.png`), {
      idempotent: true,
      headers: authHeaders(),
    });
  } catch {
    throw new Error("Couldn't get your ticket's picture. Check your internet connection and try again.");
  }
  await Asset.create(picture.uri);
}
