import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { View } from "react-native";
import { useAuth } from "../context/auth";
import { errorMessage } from "../lib/api";
import { colors, space } from "../theme";
import { Button, Muted } from "./ui";

/** "Continue with Google", for logging in and signing up. */
export function GoogleButton({ disabled, onError }: { disabled?: boolean; onError: (message: string | null) => void }) {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);

  const press = async () => {
    setBusy(true);
    onError(null);
    try {
      // The navigator moves to the app once signed in.
      if (await signInWithGoogle()) return;
    } catch (err) {
      onError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <Button
      title="Continue with Google"
      variant="secondary"
      icon={<Ionicons name="logo-google" size={18} color={colors.ink} />}
      onPress={() => void press()}
      loading={busy}
      disabled={disabled}
    />
  );
}

/** A line with "or" in the middle. */
export function OrDivider() {
  const line = { flex: 1, height: 1, backgroundColor: colors.line };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <View style={line} />
      <Muted>or</Muted>
      <View style={line} />
    </View>
  );
}
