import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useState } from "react";
import { AppState, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { GetVerified } from "../components/GetVerified";
import { Badge, Button, Card, ErrorState, Field, Loading, Muted, Notice, SectionTitle, Text, Title } from "../components/ui";
import { PinField, WithdrawalPin } from "../components/WithdrawalPin";
import { useApi } from "../hooks/useApi";
import { useReloadOnFocus } from "../hooks/useReloadOnFocus";
import { api, ApiError, errorMessage } from "../lib/api";
import { ask } from "../lib/ask";
import { eventDate, money, plural, shortDate } from "../lib/format";
import type { Earnings, EventEarning, Withdrawal } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";

const STATUS: Record<Withdrawal["status"], { label: string; tone: "success" | "warning" | "danger" }> = {
  PENDING: { label: "Requested", tone: "warning" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Declined", tone: "danger" },
  REVERSED: { label: "Returned by bank", tone: "danger" },
};

/** An organizer's balance, withdrawing it, where each withdrawal is, and what each event earned. */
export default function EarningsScreen() {
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.earnings);
  const headerHeight = useHeaderHeight();

  // Up to date after changing the bank account, and on coming back to the app.
  useReloadOnFocus(reload);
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
  const { balance, withdrawals, byEvent, account, earlyPercent, promiseHours, pin, verification } = data;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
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

        {verification ? <GetVerified verification={verification} payouts onAsked={reload} /> : null}

        <Card style={{ gap: space.md }}>
          <Title size={20}>Withdraw</Title>
          <Withdraw data={data} onChanged={reload} />
        </Card>

        <View>
          <SectionTitle>Your withdrawals</SectionTitle>
          {withdrawals.length === 0 ? (
            <Muted>{`None yet. We send each one within ${promiseHours} hours and tell you here and by email.`}</Muted>
          ) : (
            <View style={{ gap: space.md }}>
              {withdrawals.map((w) => (
                <WithdrawalCard key={w.id} withdrawal={w} promiseHours={promiseHours} />
              ))}
            </View>
          )}
        </View>

        <View>
          <SectionTitle>Earnings by event</SectionTitle>
          {byEvent.length === 0 ? (
            <Muted>Earnings from paid tickets show here.</Muted>
          ) : (
            <View style={styles.list}>
              {byEvent.map((e, i) => (
                <EventRow key={e.id} event={e} line={i > 0} early={balance.verified ? earlyPercent : 0} />
              ))}
            </View>
          )}
        </View>

        <View style={{ gap: space.md }}>
          <SectionTitle style={{ marginBottom: 0 }}>How it works</SectionTitle>
          <Muted>You keep the full price of every ticket. Buyers pay the service fee on top.</Muted>
          {(balance.verified
            ? [
                `${earlyPercent}% of each sale is yours to withdraw as soon as it's paid. The other ${100 - earlyPercent}% unlocks when the event ends.`,
                "Choose an amount. It shows as Requested while we send it to your bank.",
                `We send it within ${promiseHours} hours. It changes to Paid, and we email you.`,
              ]
            : [
                `An event's money is yours to withdraw when it ends. Once you're verified, ${earlyPercent}% of each sale can be withdrawn straight away.`,
                "Choose an amount. It shows as Requested while we send it to your bank.",
                `We send it within ${promiseHours} hours. It changes to Paid, and we email you.`,
              ]
          ).map((text, i) => (
            <View key={i} style={{ flexDirection: "row", gap: space.md }}>
              <View style={styles.step}>
                <Text style={{ color: colors.brandDark, fontFamily: fonts.bold, fontSize: 13 }}>{i + 1}</Text>
              </View>
              <Muted style={{ flex: 1 }}>{text}</Muted>
            </View>
          ))}
        </View>

        <Card style={{ gap: space.md }}>
          <Title size={20}>Bank account</Title>
          {account ? <Muted>{`${account.accountName}\n${account.bankName} · ••••${account.last4}`}</Muted> : <Muted>Where your withdrawals are paid. You haven't added one yet.</Muted>}
          <Button title={account ? "Change" : "Add bank account"} variant="secondary" onPress={() => router.push("/bank-account")} style={{ minHeight: 44 }} />
        </Card>

        {pin.set ? (
          <Card style={{ gap: space.md }}>
            <Title size={20}>Withdrawal PIN</Title>
            <WithdrawalPin isSet needsPassword={pin.needsPassword} onChanged={reload} />
          </Card>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function WithdrawalCard({ withdrawal: w, promiseHours }: { withdrawal: Withdrawal; promiseHours: number }) {
  const manual = w.kind !== "WITHDRAWAL";
  const s = manual ? STATUS.SUCCESS : (STATUS[w.status] ?? STATUS.PENDING);
  return (
    <Card style={{ gap: 4 }}>
      <View style={styles.between}>
        <Title size={20}>{money(w.amountKobo)}</Title>
        <Badge label={s.label} tone={s.tone} />
      </View>
      <Muted style={{ fontSize: 13 }}>{`${manual ? "Paid by Look4Event" : "Requested"} ${eventDate(w.createdAt)}`}</Muted>
      {!manual && w.status === "SUCCESS" ? <Muted style={{ fontSize: 13 }}>{`Sent ${eventDate(w.completedAt ?? w.createdAt)}`}</Muted> : null}
      {w.note ? <Muted style={{ fontSize: 13 }}>{w.note}</Muted> : null}
      {w.reference ? (
        <Muted style={{ fontSize: 12 }} selectable>
          Ref {w.reference}
        </Muted>
      ) : null}
      {!manual && w.status === "PENDING" ? <OnItsWay expected={new Date(new Date(w.createdAt).getTime() + promiseHours * 3600e3)} /> : null}
      {w.status === "FAILED" || w.status === "REVERSED" ? (
        <Notice tone="danger">{`The money is back in your balance, so you can request it again.${w.failureReason ? ` Reason: ${w.failureReason}` : ""}`}</Notice>
      ) : null}
    </Card>
  );
}

/** Requested, Sending, Paid: where a withdrawal is, until Look4Event sends it. */
function OnItsWay({ expected }: { expected: Date }) {
  return (
    <View style={{ gap: space.sm, marginTop: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessible accessibilityLabel="Requested. Sending now. Paid is next.">
        {(["Requested", "Sending", "Paid"] as const).map((label, i) => (
          <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {i ? <View style={styles.track} /> : null}
            <Ionicons name={i === 0 ? "checkmark-circle" : i === 1 ? "ellipsis-horizontal-circle" : "ellipse-outline"} size={17} color={i === 0 ? colors.accent : i === 1 ? colors.brand : colors.muted} />
            <Text style={{ fontSize: 13, color: i === 2 ? colors.muted : colors.ink, fontFamily: i === 1 ? fonts.semibold : fonts.body }}>{label}</Text>
          </View>
        ))}
      </View>
      <Muted style={{ fontSize: 13 }}>{`Expected by ${eventDate(expected.toISOString())}. You'll see Paid here, and get an email, as soon as it's sent.`}</Muted>
    </View>
  );
}

function EventRow({ event: e, line, early }: { event: EventEarning; line: boolean; early: number }) {
  const router = useRouter();
  const day = shortDate(e.endsAt ?? e.startsAt);
  const when = e.ended ? "Ended · available" : early ? `${early}% available now · rest after ${day}` : `Unlocks after ${day}`;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/manage/[id]", params: { id: e.id } })}
      accessibilityRole="link"
      accessibilityLabel={`${e.title}, ${money(e.earnedKobo)} from ${plural(e.tickets, "ticket")}. ${when}`}
      style={({ pressed }) => [styles.event, line && { borderTopWidth: 1, borderTopColor: colors.line }, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: fonts.semibold }} numberOfLines={2}>
          {e.title}
        </Text>
        <Muted style={{ fontSize: 13 }}>{`${when} · ${plural(e.tickets, "ticket")}`}</Muted>
      </View>
      <Text style={{ fontFamily: fonts.semibold }}>{money(e.earnedKobo)}</Text>
    </Pressable>
  );
}

/** Asking for money, or what to set up first. */
function Withdraw({ data, onChanged }: { data: Earnings; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const { balance, account, minimumKobo, promiseHours } = data;
  const [digits, setDigits] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!data.pin.set) return <WithdrawalPin isSet={false} needsPassword={data.pin.needsPassword} onChanged={onChanged} />;
  if (!account) {
    return (
      <>
        <Muted>Add the bank account you want to be paid into first.</Muted>
        <Button title="Add bank account" onPress={() => router.push("/bank-account")} />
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
    if (!(await ask(`Withdraw ${money(amount * 100)}?`, `We'll send it to ${to}.`, "Withdraw", { danger: false }))) return;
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
      <Muted style={{ fontSize: 13 }}>{`To ${to}`}</Muted>
      <PinField label="Your withdrawal PIN" value={pin} onChange={setPin} editable={!busy} />
      <Button title="Withdraw" onPress={() => void send()} loading={busy} disabled={!digits || Boolean(problem) || pin.length !== 4} />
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
  list: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg },
  event: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  step: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  track: { width: 14, height: 1, backgroundColor: colors.line },
});
