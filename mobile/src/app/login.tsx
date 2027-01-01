import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { GoogleButton, OrDivider } from "../components/GoogleButton";
import { Button, Field, Muted, Notice, Text, Title } from "../components/ui";
import { useAuth } from "../context/auth";
import { errorMessage } from "../lib/api";
import { colors, fonts, space } from "../theme";

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      // The navigator moves to the app once signed in.
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <FormScreen safeTop>
      <View style={{ marginTop: space.xxl, marginBottom: space.lg, gap: space.md }}>
        <Image source={require("../../assets/icon.png")} style={{ width: 56, height: 56, borderRadius: 14 }} />
        <Title size={34}>Welcome back</Title>
        <Muted>Log in to get tickets for events at OOU.</Muted>
      </View>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <GoogleButton disabled={busy} onError={setError} />
      <OrDivider />

      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
        returnKeyType="next"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button title="Log in" onPress={submit} loading={busy} />

      <Link href="/forgot-password" style={{ alignSelf: "center", paddingVertical: space.sm }}>
        <Text style={{ color: colors.brand, fontFamily: fonts.semibold }}>Forgot your password?</Text>
      </Link>

      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, paddingBottom: space.md }}>
        <Muted>New to Look4Event?</Muted>
        <Link href="/signup">
          <Text style={{ color: colors.brand, fontFamily: fonts.semibold }}>Create an account</Text>
        </Link>
      </View>
    </FormScreen>
  );
}
