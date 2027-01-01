import { useState } from "react";
import { View } from "react-native";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import { space } from "../theme";
import { Button, Notice } from "./ui";

/** Sends the confirmation link again, and checks whether it has been opened. */
export function VerifyEmail({ onConfirmed }: { onConfirmed?: () => void }) {
  const { user, refreshUser } = useAuth();
  const [busy, setBusy] = useState<"send" | "check" | null>(null);
  const [note, setNote] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  const send = async () => {
    setBusy("send");
    try {
      const { alreadyVerified } = await api.resendVerification();
      if (alreadyVerified) {
        await refreshUser();
        onConfirmed?.();
      } else setNote({ tone: "success", text: `We've sent a link to ${user?.email}. Open it, then come back here. Check your spam folder too.` });
    } catch (err) {
      setNote({ tone: "danger", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("check");
    try {
      const { user: me } = await api.me();
      await refreshUser();
      if (me?.emailVerifiedAt) onConfirmed?.();
      else setNote({ tone: "info", text: "Not confirmed yet. Open the link in the email first." });
    } catch (err) {
      setNote({ tone: "danger", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      <Button title="Send the link again" variant="secondary" onPress={send} loading={busy === "send"} />
      <Button title="I've confirmed it" onPress={check} loading={busy === "check"} />
    </View>
  );
}
