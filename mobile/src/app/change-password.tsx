import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { Button, Field, Muted, Notice } from "../components/ui";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { user, replaceToken, refreshUser } = useAuth();
  const first = user?.hasPassword === false; // a Google account without one yet
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (next.length < 8) return setError("Your new password needs at least 8 characters.");
    if (next !== confirm) return setError("The new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const { token } = await api.changePassword(current, next);
      // Older tokens stop working after a password change, so keep the fresh one.
      await replaceToken(token);
      if (first) await refreshUser().catch(() => undefined);
      Alert.alert(first ? "Password set" : "Password changed", first ? "You can now log in with your email too." : "You've been logged out on your other devices.");
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: first ? "Set a password" : "Change password" }} />
      {first ? <Muted>Add a password to also log in with your email. Continue with Google keeps working.</Muted> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {first ? null : (
        <Field
          label="Current password"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
        />
      )}
      <Field
        label="New password"
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint="At least 8 characters."
      />
      <Field
        label="New password again"
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={save}
      />
      <Button title={first ? "Set password" : "Change password"} onPress={save} loading={busy} />
      <Muted style={{ fontSize: 13 }}>This logs you out everywhere else. You stay logged in on this phone.</Muted>
    </FormScreen>
  );
}
