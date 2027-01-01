import { useState } from "react";
import { Alert } from "react-native";
import { copyText, eventLink, shareEventFlyer, shareEventLink, type ShareableEvent } from "../lib/share";
import { Choice, Sheet } from "./Sheet";

/** Share an event: its flyer as a picture, or its link. */
export function ShareSheet({ event, open, onClose }: { event: ShareableEvent & { imageUrl: string | null }; open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);

  const sendFlyer = async () => {
    setBusy(true);
    try {
      await shareEventFlyer(event);
      onClose();
    } catch {
      Alert.alert("Couldn't get the flyer", "Check your internet connection and try again, or send the link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} title="Share this event" onClose={onClose}>
      {event.imageUrl ? (
        <Choice
          icon="image-outline"
          title={busy ? "Getting the flyer…" : "Send the flyer"}
          body="As a picture. We copy the details and link for you: paste them under it."
          onPress={sendFlyer}
          busy={busy}
        />
      ) : null}
      <Choice
        icon="share-social-outline"
        title="Send the link"
        body="With the date, place and price."
        onPress={() => {
          onClose();
          void shareEventLink(event);
        }}
      />
      <Choice
        icon="link-outline"
        title="Copy the link"
        onPress={async () => {
          await copyText(eventLink(event.slug));
          onClose();
          Alert.alert("Link copied");
        }}
      />
    </Sheet>
  );
}
