import { useFocusEffect } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { Alert, AppState, KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Badge, Button, Card, ErrorState, Field, Loading, Muted, Notice, SectionTitle, Text, Title } from "../components/ui";
import { PinField, WithdrawalPin } from "../components/WithdrawalPin";
import { useApi } from "../hooks/useApi";
import { api, ApiError, errorMessage } from "../lib/api";
import { absoluteUrl } from "../lib/config";
import { eventDate, money } from "../lib/format";
import type { Earnings, Withdrawal } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";

const STATUS: Record<Withdrawal["status"], { label: string; tone: "success" | "warning" | "danger" }> = {
  PENDING: { label: "Requested", tone: "warning" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Declined", tone: "danger" },
  REVERSED: { label: "Returned by bank", tone: "danger" },
};

const openWebsite = () => void WebBrowser.openBrowserAsync(absoluteUrl("/organizer/payouts#bank-account")!);

/** An organizer's balance, withdrawing it, and where each withdrawal is. */
export default function EarningsScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.earnings);
  const headerHeight = useHeaderHeight();

  // Up to date on opening, and on coming back from the website or a notification.
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") void reload();
      });
      return () => sub.remove();
    }, [reload]),
  );

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { balance, withdrawals, earlyPercent, promiseHours, pin } = data;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      >
        {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}

        <View style={styles.hero}>
          <Text style={styles.heroMuted}>Available to withdraw</Text>
          <Title size={40} style={{ color: colors.paper }}>
            {money(balance.availableKobo)}
          </Title>
          <View style={styles.heroRows}>
            <Row label="Unlocks when your events end" value={money(balance.lockedKobo)} />
            <Row label="Requested, on its way" value={money(balance.pendingKobo)} />
            <Row label="Paid to your bank" value={money(balance.paidOutKobo - balance.pendingKobo + balance.splitKobo)} />
            <Row label="Total earned" value={money(balance.earnedKobo + balance.splitKobo)} />
          </View>
        </View>

        {balance.balanceKobo < 0 ? (
          <Notice tone="danger">
            {`Refunds after your last withdrawal mean you owe Look4Event ${money(-balance.balanceKobo)}. It's taken from your next earnings.`}
          </Notice>
        ) : null}

        <Muted>
          {balance.verified
            ? `${earlyPercent}% of each ticket sale is yours to withdraw as soon as it's paid. The other ${100 - earlyPercent}% unlocks when the event ends.`
            : `Each event's money is yours to withdraw once the event ends, and we verify you before your first payout. Once you're verified, ${earlyPercent}% of each sale can be withdrawn straight away. Ask to be verified on the website.`}
        </Muted>

        <Card style={{ gap: space.md }}>
          <Title size={20}>Withdraw</Title>
          <Withdraw data={data} onChanged={reload} />
        </Card>

        <Card style={{ gap: space.md }}>
          <Title size={20}>Withdrawal PIN</Title>
          <WithdrawalPin isSet={pin.set} needsPassword={pin.needsPassword} onChanged={reload} />
        </Card>

        <View>
          <SectionTitle>Your withdrawals</SectionTitle>
          {withdrawals.length === 0 ? (
            <Muted>{`None yet. We send each one within ${promiseHours} hours and tell you here and by email.`}</Muted>
          ) : (
            <View style={{ gap: space.md }}>
              {withdrawals.map((w) => {
                const s = STATUS[w.status] ?? STATUS.PENDING;
                return (
                  <Card key={w.id} style={{ gap: 4 }}>
                    <View style={styles.between}>
                      <Title size={20}>{money(w.amountKobo)}</Title>
                      <Badge label={s.label} tone={s.tone} />
                    </View>
                    <Muted style={{ fontSize: 13 }}>
                      {w.kind === "WITHDRAWAL" ? "Requested" : "Paid by Look4Event"} {eventDate(w.createdAt)}
                    </Muted>
                    {w.status === "SUCCESS" && w.kind === "WITHDRAWAL" && w.completedAt ? (
                      <Muted style={{ fontSize: 13 }}>Sent {eventDate(w.completedAt)}</Muted>
                    ) : null}
                    {w.note ? <Muted style={{ fontSize: 13 }}>{w.note}</Muted> : null}
                    {w.reference ? (
                      <Muted style={{ fontSize: 12 }} selectable>
                        Ref {w.reference}
                      </Muted>
                    ) : null}
                    {w.status === "FAILED" || w.status === "REVERSED" ? (
                      <Notice tone="danger">{`The money is back in your balance, so you can request it again.${w.failureReason ? ` Reason: ${w.failureReason}` : ""}`}</Notice>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Withdraw({ data, onChanged }: { data: Earnings; onChanged: () => Promise<void> }) {
  const { balance, account, minimumKobo, promiseHours } = data;
  const [digits, setDigits] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!data.pin.set) return <Muted>Create your withdrawal PIN below first.</Muted>;
  if (!account) {
    return (
      <>
        <Muted>Add the bank account you want to be paid into first. You do that on the website.</Muted>
        <Button title="Add bank account" onPress={openWebsite} />
      </>
    );
  }

  const to = `${account.bankName} ••••${account.last4} (${account.accountName})`;
  const success = done ? <Notice tone="success">{done}</Notice> : null;
  if (balance.availableKobo < minimumKobo) {
    return (
      <>
        {success}
        <Muted>{`Nothing to withdraw right now. You can withdraw once there's at least ${money(minimumKobo)} available.`}</Muted>
      </>
    );
  }

  const maxNaira = Math.floor(balance.availableKobo / 100);
  const amount = Number(digits) || 0;
  const problem =
    !digits ? null : amount * 100 < minimumKobo ? `The smallest withdrawal is ${money(minimumKobo)}` : amount > maxNaira ? `You can withdraw up to ${money(maxNaira * 100)}` : null;

  const send = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await api.withdraw(amount, pin);
      setDigits("");
      setDone(`We've got your request for ${money(amount * 100)}. We'll send it within ${promiseHours} hours and tell you when it's sent.`);
    } catch (err) {
      setError(
        err instanceof ApiError && err.isNetwork
          ? "The connection dropped. Check your withdrawals below before trying again, in case the request went through."
          : errorMessage(err),
      );
    } finally {
      setPin("");
      await onChanged();
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert(`Withdraw ${money(amount * 100)}?`, `We'll send it to ${to}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Withdraw", onPress: () => void send() },
    ]);

  return (
    <>
      {success}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Amount (₦)"
        value={digits}
        onChangeText={(t) => setDigits(t.replace(/\D/g, "").slice(0, 9))}
        keyboardType="number-pad"
        placeholder="0"
        editable={!busy}
        error={problem}
        hint={`Up to ${money(maxNaira * 100)}`}
      />
      <Button title="Withdraw it all" variant="ghost" onPress={() => setDigits(String(maxNaira))} disabled={busy} style={{ minHeight: 44 }} />
      <Muted style={{ fontSize: 13 }}>{`To ${to}. To change it, use the website.`}</Muted>
      <PinField label="Your withdrawal PIN" value={pin} onChange={setPin} editable={!busy} />
      <Button title="Withdraw" onPress={confirm} loading={busy} disabled={!digits || Boolean(problem) || pin.length !== 4} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.between}>
      <Text style={[styles.heroMuted, { flex: 1 }]}>{label}</Text>
      <Text style={{ color: colors.paper, fontFamily: fonts.semibold }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.ink, borderRadius: radius.xl, padding: space.xl, gap: space.xs },
  heroMuted: { color: colors.sand, fontSize: 14 },
  heroRows: { marginTop: space.lg, gap: space.sm },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
});
