import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useState, type ReactElement } from "react";
import { Alert, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../lib/api";
import { eventDate, money, monthYear } from "../lib/format";
import type { Transaction } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";
import { RefundAsk } from "./RefundAsk";
import { Stats } from "./Stats";
import { Badge, Button, EmptyState, ErrorState, Loading, Muted, SectionTitle, Text } from "./ui";

const KIND: Record<Transaction["kind"], { icon: React.ComponentProps<typeof Ionicons>["name"]; bg: string; fg: string }> = {
  payment: { icon: "card-outline", bg: colors.brandSoft, fg: colors.brandDark },
  free: { icon: "ticket-outline", bg: colors.brandSoft, fg: colors.brandDark },
  not_completed: { icon: "alert-circle-outline", bg: colors.sand, fg: colors.muted },
  refund_asked: { icon: "paper-plane-outline", bg: colors.warningSoft, fg: colors.warning },
  refund_declined: { icon: "ban-outline", bg: colors.dangerSoft, fg: colors.danger },
  refund_started: { icon: "time-outline", bg: colors.warningSoft, fg: colors.warning },
  refunded: { icon: "return-down-back-outline", bg: colors.accentSoft, fg: colors.accent },
  sent: { icon: "paper-plane-outline", bg: colors.sand, fg: colors.ink },
  received: { icon: "ticket-outline", bg: colors.accentSoft, fg: colors.accent },
};

/** What a payment's order is now, when that isn't simply "paid". */
const STANDING = {
  PAID: { label: "Paid", tone: "success" },
  REFUND_PENDING: { label: "Refund on its way", tone: "warning" },
  REFUNDED: { label: "Refunded", tone: "info" },
} as const;

/** Every payment, refund and ticket sent or received, newest first, by month. */
export function Transactions({ header }: { header?: ReactElement }) {
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.transactions);

  if (!data) {
    return (
      <View style={{ flex: 1 }}>
        {header ? <View style={{ padding: space.lg, paddingBottom: 0 }}>{header}</View> : null}
        {loading ? <Loading /> : <ErrorState message={error ?? "Please try again."} onRetry={reload} />}
      </View>
    );
  }

  const months: { title: string; data: Transaction[] }[] = [];
  for (const t of data.transactions) {
    const title = monthYear(t.at);
    const last = months[months.length - 1];
    if (last?.title === title) last.data.push(t);
    else months.push({ title, data: [t] });
  }

  return (
    <SectionList
      sections={months}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl, flexGrow: 1 }}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={
        <View style={{ gap: space.lg }}>
          {header}
          <Stats
            items={[
              { label: "Total spent", value: money(data.summary.totalSpentKobo), icon: "cash-outline" },
              { label: "Refunded to you", value: money(data.summary.refundedKobo), icon: "return-down-back-outline" },
              { label: "Tickets bought", value: String(data.summary.ticketsBought), icon: "ticket-outline" },
            ]}
          />
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          title="No transactions yet"
          body="Your payments, refunds and tickets show up here."
          action={<Button title="Find events" onPress={() => router.navigate("/explore")} />}
        />
      }
      renderSectionHeader={({ section }) => <SectionTitle style={{ marginTop: space.xl }}>{section.title}</SectionTitle>}
      renderItem={({ item, index, section }) => <Line t={item} first={index === 0} last={index === section.data.length - 1} onChanged={reload} />}
      ListFooterComponent={
        data.transactions.length ? (
          <Muted style={{ marginTop: space.xl }}>
            Charged but don't see your ticket?{" "}
            <Text style={styles.link} onPress={() => router.push({ pathname: "/web", params: { path: "/help", title: "Help" } })} accessibilityRole="link">
              Contact Look4Event support
            </Text>{" "}
            with your payment reference.
          </Muted>
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
}

function Line({ t, first, last, onChanged }: { t: Transaction; first: boolean; last: boolean; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const k = KIND[t.kind];
  const order = t.order;
  const standing = (t.kind === "payment" || t.kind === "free") && order ? STANDING[order.status as keyof typeof STANDING] : undefined;
  const hasRef = t.reference && (t.kind === "payment" || t.kind === "not_completed" || t.kind === "free");
  return (
    <View style={[styles.line, first && styles.first, last && styles.last]}>
      <View style={[styles.icon, { backgroundColor: k.bg }]}>
        <Ionicons name={k.icon} size={17} color={k.fg} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.between}>
          <Text style={{ flex: 1, fontFamily: fonts.semibold }}>{t.title}</Text>
          <Amount t={t} />
        </View>
        <View style={styles.between}>
          <Text
            style={{ flex: 1, fontSize: 14 }}
            numberOfLines={1}
            onPress={t.event.hidden ? undefined : () => router.push({ pathname: "/event/[slug]", params: { slug: t.event.slug } })}
            accessibilityRole={t.event.hidden ? undefined : "link"}
          >
            {t.event.title}
          </Text>
          {standing ? <Badge label={standing.label} tone={standing.tone} /> : null}
        </View>
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>
          {t.detail} · {eventDate(t.at)}
        </Muted>
        {hasRef ? (
          <Muted style={{ fontSize: 12, lineHeight: 17 }} selectable>
            Ref {t.reference}
          </Muted>
        ) : null}
        {t.kind === "not_completed" && order?.status === "PENDING" ? <CheckPayment reference={t.reference!} onChecked={onChanged} /> : null}
        {t.kind === "payment" && order?.status === "PAID" && order.refundAskStatus === "PENDING" ? (
          <Text style={{ color: colors.warning, fontFamily: fonts.semibold, fontSize: 13 }}>Refund requested. We'll email you our answer.</Text>
        ) : null}
        {t.kind === "payment" && order?.canAskForRefund ? <RefundAsk reference={t.reference!} amountKobo={t.amountKobo} onSent={onChanged} /> : null}
      </View>
    </View>
  );
}

/** −₦4,280 for money out, +₦4,280 for money back, grey when nothing moved. */
function Amount({ t }: { t: Transaction }) {
  if (t.direction === "out") return <Text style={styles.amount}>−{money(t.amountKobo)}</Text>;
  if (t.direction === "in") return <Text style={[styles.amount, { color: colors.accent }]}>+{money(t.amountKobo)}</Text>;
  if (t.kind === "free") return <Text style={[styles.amount, { color: colors.muted }]}>Free</Text>;
  if (t.amountKobo > 0) return <Text style={[styles.amount, { color: colors.muted, fontFamily: fonts.body }]}>{money(t.amountKobo)}</Text>;
  return null;
}

/** Charged but no ticket? Checks an unfinished payment again. */
function CheckPayment({ reference, onChecked }: { reference: string; onChecked: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      await api.checkPayment(reference);
      await onChecked();
    } catch (err) {
      Alert.alert("Couldn't check the payment", errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return <Button title="Check payment" variant="secondary" onPress={check} loading={busy} style={{ minHeight: 40, marginTop: space.xs }} />;
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    gap: space.md,
    padding: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.line,
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginTop: 1 },
  between: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.md },
  amount: { fontFamily: fonts.semibold, fontVariant: ["tabular-nums"] },
  link: { color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 14 },
});
