import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, errorMessage } from "../lib/api";
import { money } from "../lib/format";
import { colors, radius, space } from "../theme";
import { Pick } from "./Pick";
import { Button, Field, Muted, Notice, Text } from "./ui";

/** The same reasons as the website (web/src/lib/refund-reasons.ts): the server accepts only these. */
const REASONS = ["I can't make the new date or time", "I can't get to the new venue", "Something else"];

/** "Ask for a refund" on an order whose event changed after it was bought. An admin answers by email. */
export function RefundAsk({ reference, amountKobo, quantity = 1, onSent }: { reference: string; amountKobo: number; quantity?: number; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) return setError("Choose a reason.");
    setBusy(true);
    setError(null);
    try {
      await api.askForRefund(reference, reason, details.trim());
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={{ color: colors.warning, lineHeight: 20 }}>
        The organizer changed this event's date, time or venue after you bought your ticket. If you can't make it anymore, you can ask for a refund before it starts.
        {quantity > 1 ? ` It covers your whole order (${quantity} tickets).` : ""}
      </Text>
      {!open ? (
        <Button title="Ask for a refund" variant="secondary" onPress={() => setOpen(true)} style={{ minHeight: 42 }} />
      ) : (
        <>
          <Muted style={{ fontSize: 13 }}>If it's approved, you get back everything you paid: {money(amountKobo)}, service fee included.</Muted>
          {REASONS.map((r) => (
            <Pick key={r} title={r} on={reason === r} onPress={() => setReason(r)} />
          ))}
          <Field label="Anything else? (optional)" value={details} onChangeText={setDetails} maxLength={300} multiline />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button title="Send request" onPress={send} loading={busy} />
          <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.md, backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: space.md, marginTop: space.sm },
});
