import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useAction } from "../hooks/useAction";
import { organizerApi } from "../lib/organizer-api";
import type { Verification } from "../lib/organizer-types";
import { colors, fonts, radius, space } from "../theme";
import { Button, Text } from "./ui";

/** For organizers we haven't verified yet: what that means, and "Get verified" so they're checked before their first payout. */
export function GetVerified({ verification, payouts, onAsked }: { verification: NonNullable<Verification>; payouts?: boolean; onAsked: () => Promise<void> }) {
  const router = useRouter();
  const { busy, error, run } = useAction();

  const ask = () =>
    run("ask", async () => {
      await organizerApi.askToBeVerified();
      await onAsked();
    });

  return (
    <View style={styles.box}>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Ionicons name="shield-checkmark-outline" size={20} color={colors.brandDark} />
        <Text style={styles.text}>
          <Text style={[styles.text, { fontFamily: fonts.semibold }]}>You're not verified yet. </Text>
          {payouts
            ? "We confirm who you are before your first payout: we may call or WhatsApp you, and your bank account should be in your name or your club's. Get verified now so your money isn't held up."
            : "Our team checks each of your events before it goes live. Once you're verified (we check your phone and bank account name), your events go live as soon as you publish them, and you get the Verified badge."}
        </Text>
      </View>
      {error ? <Text style={{ color: colors.danger, fontSize: 14 }}>{error}</Text> : null}
      {verification.requested ? (
        <Text style={{ color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 14 }}>Requested. We'll call or WhatsApp you soon.</Text>
      ) : verification.hasBankAccount ? (
        <Button title="Get verified" onPress={() => void ask()} loading={busy !== null} style={{ minHeight: 44 }} />
      ) : (
        <Button title="Add your bank account to get verified" onPress={() => router.push("/bank-account")} style={{ minHeight: 44 }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.brandSoft },
  text: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20 },
});
