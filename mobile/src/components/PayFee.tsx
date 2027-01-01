import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Alert, type StyleProp, type ViewStyle } from "react-native";
import { useState } from "react";
import { errorMessage } from "../lib/api";
import { startFeePayment } from "../lib/hosting-fee";
import { colors } from "../theme";
import { Button } from "./ui";

/** Starts an event's hosting-fee payment and opens it. */
export function PayFee({ eventId, label, style }: { eventId: string; label: string; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const pay = async () => {
    setBusy(true);
    try {
      router.push({ pathname: "/payment/[reference]", params: { reference: await startFeePayment(eventId) } });
    } catch (err) {
      Alert.alert("Couldn't start the payment", errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return <Button title={label} onPress={() => void pay()} loading={busy} icon={<Ionicons name="lock-closed" size={15} color={colors.white} />} style={style} />;
}
