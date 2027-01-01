import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { Button, Card, Field, Muted, Notice, Title } from "../components/ui";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import { appScreen } from "../lib/links";
import { space } from "../theme";

/** For guests of private and code-only events: get your links again by email, or open an invite link here. */
export default function FindEventsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [email, setEmail] = useState(user?.email ?? "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  const send = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address");
    setBusy(true);
    setError(null);
    try {
      await api.sendGuestLinks(email.trim());
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openLink = () => {
    const screen = /\/invite\//.test(link) ? appScreen(link.trim()) : null;
    if (!screen) return setLinkError("Paste the whole invite link, e.g. https://look4event.com/invite/…");
    setLinkError(null);
    router.push(screen);
  };

  return (
    <FormScreen>
      <View style={{ gap: space.sm }}>
        <Title size={28}>Find my events</Title>
        <Muted>Registered for a private or code-only event? Type the email you registered with and we'll email you the links to all your upcoming events. No account needed.</Muted>
      </View>
      {sent ? (
        <Notice tone="success">{`If ${email.trim()} is registered for any upcoming events, the links are on their way. It can take a minute; check your spam folder too.`}</Notice>
      ) : (
        <>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            error={error}
            returnKeyType="send"
            onSubmitEditing={send}
          />
          <Button title="Send my links" onPress={send} loading={busy} />
        </>
      )}
      <Card style={{ gap: space.md }}>
        <View>
          <Title size={20}>Have an invite link?</Title>
          <Muted style={{ marginTop: 4 }}>Paste it here to open the event and register.</Muted>
        </View>
        <Field label="Invite link" value={link} onChangeText={setLink} placeholder="https://look4event.com/invite/…" autoCapitalize="none" autoCorrect={false} error={linkError} />
        <Button title="Open the event" variant="secondary" onPress={openLink} disabled={!link.trim()} />
      </Card>
      {user ? null : <Muted>Bought a ticket instead? Log in to see it in My tickets, or tap "Find it" on the event's page.</Muted>}
    </FormScreen>
  );
}
