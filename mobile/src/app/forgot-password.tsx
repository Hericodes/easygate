import { useRouter } from "expo-router";
import { useState } from "react";
import { FormScreen } from "../components/FormScreen";
import { Button, Field, Muted, Notice, Title } from "../components/ui";
import { api, errorMessage } from "../lib/api";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim()) return setError("Enter the email address you signed up with.");
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <FormScreen>
        <Title size={26}>Check your email</Title>
        <Muted>
          If an account uses {email.trim()}, we've sent it a link to set a new password. Open the link on any device: it
          opens the Look4Event website, where you choose the new password. Then come back here and log in.
        </Muted>
        <Muted>Can't find it? Check your spam folder.</Muted>
        <Button title="Back to log in" onPress={() => router.back()} />
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <Muted>Enter your email and we'll send you a link to set a new password.</Muted>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        onSubmitEditing={submit}
      />
      <Button title="Send reset link" onPress={submit} loading={busy} />
    </FormScreen>
  );
}
