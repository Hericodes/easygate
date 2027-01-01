import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { openOutside } from "../components/WebPage";
import { Button, Card, ErrorState, Field, Loading, Muted, Notice, Text, Title } from "../components/ui";
import { useAuth } from "../context/auth";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../lib/api";
import { API_URL } from "../lib/config";
import { appScreen, opensInApp } from "../lib/links";
import { pendingScanCount } from "../lib/offline-scan";
import { space } from "../theme";

/** Deletes the account for good (web/src/lib/delete-account.ts has the rules). */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { data: check, error: loadError, reload } = useApi(api.deletionCheck);
  const [secret, setSecret] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scans, setScans] = useState(0);

  // Checked again on every visit, e.g. after coming back from finishing something on the list.
  useFocusEffect(
    useCallback(() => {
      void reload();
      void pendingScanCount().then(setScans);
    }, [reload]),
  );

  if (!check) return loadError ? <ErrorState message={loadError} onRetry={reload} /> : <Loading />;
  const byPassword = check.method === "password";

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      setSentTo((await api.sendDeletionCode()).sentTo);
      setSecret("");
    });

  const remove = () =>
    run(async () => {
      await api.deleteAccount(byPassword ? { password: secret } : { code: secret });
      await signOut(); // also wipes tickets saved on this phone, and takes people back to the tabs
      Alert.alert("Your account is deleted", "You can keep browsing events, or sign up again any time.");
    });

  const confirm = () =>
    Alert.alert("Delete your account for good?", "This can't be undone.", [
      { text: "Keep my account", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove() },
    ]);

  const open = (href: string) => {
    const screen = appScreen(href);
    if (screen) router.push(screen);
    else if (opensInApp(href)) router.push({ pathname: "/web", params: { path: href, title: "Help" } });
    else openOutside(`${API_URL}${href}`);
  };

  if (check.blockers.length) {
    return (
      <FormScreen>
        <Title size={26}>Finish this first</Title>
        {check.blockers.map((b) => (
          <Card key={b.text} style={{ gap: space.md }}>
            <Text style={{ lineHeight: 21 }}>{b.text}</Text>
            <Button title={b.label} variant="secondary" onPress={() => open(b.href)} />
          </Card>
        ))}
        <Button title="Check again" variant="ghost" onPress={reload} />
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <View style={{ gap: space.sm }}>
        <Title size={26}>Delete your account for good</Title>
        <Muted>
          We remove your name, email, phone number, photo, bank details, saved events and follows. We keep records of payments,
          without your name, for tax and accounting.
        </Muted>
      </View>
      {check.warnings.map((w) => (
        <Notice key={w} tone="warning">{w}</Notice>
      ))}
      {scans ? (
        <Notice tone="warning">{`${scans} check-in${scans === 1 ? "" : "s"} made offline on this phone will be lost. Open the scanner with internet first to upload them.`}</Notice>
      ) : null}
      {byPassword ? (
        <Field
          label="Your password"
          value={secret}
          onChangeText={setSecret}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          editable={!busy}
          hint="Forgot it? Log out and tap “Forgot your password?” on the login screen."
        />
      ) : sentTo ? (
        <Field
          label={`6-digit code sent to ${sentTo}`}
          value={secret}
          onChangeText={(t) => setSecret(t.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          editable={!busy}
        />
      ) : (
        <Muted>We'll email a 6-digit code to {check.email} to check it's you.</Muted>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {byPassword || sentTo ? (
        <Button title="Delete my account" variant="danger" onPress={confirm} loading={busy} disabled={byPassword ? !secret : secret.length !== 6} />
      ) : (
        <Button title="Send me a code" onPress={() => void sendCode()} loading={busy} />
      )}
      {sentTo ? <Button title="Send a new code" variant="ghost" onPress={() => void sendCode()} disabled={busy} /> : null}
    </FormScreen>
  );
}
