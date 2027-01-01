import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { GoogleButton, OrDivider } from "../components/GoogleButton";
import { Button, Field, Muted, Notice, Text, Title } from "../components/ui";
import { useAuth } from "../context/auth";
import { errorMessage } from "../lib/api";
import { colors, fonts, space } from "../theme";

export default function SignupScreen() {
  const { signUp } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (name.trim().length < 2) return setError("Enter your name.");
    if (!email.trim()) return setError("Enter your email address.");
    if (password.length < 8) return setError("Your password needs at least 8 characters.");
    setBusy(true);
    setError(null);
    try {
      await signUp(name, email, password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <View style={{ gap: space.sm }}>
        <Title size={28}>Join Look4Event</Title>
        <Muted>Find parties, concerts and talks at OOU, and keep your tickets on your phone.</Muted>
      </View>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <GoogleButton disabled={busy} onError={setError} />
      <OrDivider />

      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        hint="We'll send you a link to confirm it."
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint="At least 8 characters."
        onSubmitEditing={submit}
      />
      <Button title="Create account" onPress={submit} loading={busy} />
      <Muted style={{ fontSize: 13, textAlign: "center" }}>
        By creating an account, you agree to our{" "}
        <Link href={{ pathname: "/web", params: { path: "/terms", title: "Terms" } }}>
          <Text style={styles.link}>Terms</Text>
        </Link>{" "}
        and{" "}
        <Link href={{ pathname: "/web", params: { path: "/privacy", title: "Privacy" } }}>
          <Text style={styles.link}>Privacy Policy</Text>
        </Link>
        .
      </Muted>
    </FormScreen>
  );
}

const styles = { link: { color: colors.brand, fontFamily: fonts.semibold, fontSize: 13 } };
