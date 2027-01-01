import { useState } from "react";
import { Alert, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { RefundAsk } from "../components/RefundAsk";
import { Badge, Button, Card, EmptyState, ErrorState, Loading, Muted, Text, Title } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../lib/api";
import { eventDate, money, plural, shortDate } from "../lib/format";
import type { OrderStatus } from "../lib/types";
import { colors, fonts, space } from "../theme";

const STATUS: Record<OrderStatus, { label: string; tone: "success" | "info" | "warning" | "danger" }> = {
  PAID: { label: "Paid", tone: "success" },
  PENDING: { label: "Waiting for payment", tone: "warning" },
  EXPIRED: { label: "Not completed", tone: "info" },
  FAILED: { label: "Failed", tone: "danger" },
  REFUND_PENDING: { label: "Refund on the way", tone: "warning" },
  REFUNDED: { label: "Refunded", tone: "info" },
};

export default function OrdersScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.orders);

  if (loading) return <Loading />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const orders = data?.orders ?? [];
  const summary = data?.summary;

  return (
    <FlatList
      data={orders}
      keyExtractor={(o) => o.id}
      contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      ListHeaderComponent={
        summary && orders.length ? (
          <View style={styles.stats}>
            <Stat label="Spent" value={money(summary.totalSpentKobo)} />
            <Stat label="Tickets" value={String(summary.ticketsBought)} />
            <Stat label="Events attended" value={String(summary.eventsAttended)} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={<EmptyState title="No orders yet" body="Every ticket you buy or get for free shows up here." />}
      renderItem={({ item: o }) => {
        const s = STATUS[o.status] ?? { label: o.status, tone: "info" as const };
        return (
          <Card style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
              <Title size={17} style={{ flex: 1 }} numberOfLines={2}>
                {o.event.title}
              </Title>
              <Text style={{ fontFamily: fonts.bold }}>{money(o.amountKobo)}</Text>
            </View>
            <Muted style={{ fontSize: 13 }}>
              {plural(o.quantity, `${o.ticketType.name} ticket`)} · {eventDate(o.event.startsAt)}
            </Muted>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: 2 }}>
              <Badge label={s.label} tone={s.tone} />
              <Muted style={{ fontSize: 12 }}>Ordered {shortDate(o.createdAt)}</Muted>
            </View>
            {o.status === "PENDING" ? <CheckPayment reference={o.reference} onChecked={reload} /> : null}
            {o.status === "PAID" && o.refundAskStatus === "PENDING" ? (
              <Muted style={{ fontSize: 13 }}>You asked for a refund. We'll email you our answer; your tickets keep working until then.</Muted>
            ) : null}
            {o.status === "PAID" && o.refundAskStatus === "DECLINED" ? (
              <Muted style={{ fontSize: 13 }}>Your refund request was declined{o.refundAskNote ? `: ${o.refundAskNote}` : "."}</Muted>
            ) : null}
            {o.canAskForRefund ? <RefundAsk reference={o.reference} amountKobo={o.amountKobo} onSent={reload} /> : null}
            {o.refundReason ? <Muted style={{ fontSize: 13 }}>{o.refundReason}</Muted> : null}
            <Muted style={{ fontSize: 11 }} selectable>
              Ref {o.reference}
            </Muted>
          </Card>
        );
      }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    />
  );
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Title size={20}>{value}</Title>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", gap: space.sm, marginBottom: space.xs },
  stat: {
    flex: 1,
    backgroundColor: colors.sand,
    borderRadius: 12,
    padding: space.md,
    gap: 2,
  },
});
