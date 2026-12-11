import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { Button, Field, Muted, Notice } from "../components/ui";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { replaceToken } = useAuth();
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
      Alert.alert("Password changed", "You've been logged out on your other devices.");
      router.back();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Current password"
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        hint="Leave this empty if you've only ever signed in with Google."
      />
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
      <Button title="Change password" onPress={save} loading={busy} />
      <Muted style={{ fontSize: 13 }}>This logs you out everywhere else. You stay logged in on this phone.</Muted>
    </FormScreen>
  );
}
