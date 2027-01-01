import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AdminList, Row } from "../../components/AdminList";
import { QuestionSheet, type Question } from "../../components/QuestionSheet";
import { SmallButton } from "../../components/SmallButton";
import { Badge, Button, Muted, Notice, Text } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useAdminList } from "../../hooks/useAdminList";
import { adminApi } from "../../lib/admin-api";
import type { AdminOrder } from "../../lib/admin-types";
import { ask } from "../../lib/ask";
import { eventDate, money, plural } from "../../lib/format";
import { fonts, space } from "../../theme";

const TONE: Record<string, "success" | "warning" | "danger" | "info" | "brand"> = {
  PAID: "success",
  PENDING: "warning",
  EXPIRED: "info",
  FAILED: "danger",
  REFUND_PENDING: "warning",
  REFUNDED: "brand",
};

/** Every payment: look one up, answer refund requests, or give money back. */
export default function AdminOrdersScreen() {
  const list = useAdminList(adminApi.orders, useLocalSearchParams<{ tab?: string; q?: string }>());
  const action = useAction();
  const [question, setQuestion] = useState<Question | null>(null);

  const approve = async (o: AdminOrder) => {
    if (!(await ask(`Refund ${money(o.amountKobo)}?`, `${o.user.name} gets all of it back. Their tickets stop working straight away.`, "Refund"))) return;
    await action.run(o.id, async () => {
      await adminApi.answerRefundRequest(o.id, true);
      await list.reload();
      return `${money(o.amountKobo)} is on its way back to ${o.user.name}.`;
    });
  };

  const decline = (o: AdminOrder) =>
    setQuestion({
      title: "Decline this request?",
      body: `${o.user.name} asked for ${money(o.amountKobo)} back. They keep their ${o.quantity === 1 ? "ticket" : "tickets"}.`,
      label: "Why? The buyer sees this",
      button: "Decline request",
      danger: true,
      min: 3,
      onSend: async (note) => {
        await adminApi.answerRefundRequest(o.id, false, note);
        await list.reload();
        action.setNote(`${o.user.name}'s request was declined. We've told them why.`);
      },
    });

  const refund = (o: AdminOrder) =>
    setQuestion({
      title: `Refund ${money(o.amountKobo)}?`,
      body: `${o.user.name} gets all of it back, and their tickets stop working straight away.${o.checkedIn ? ` ${o.checkedIn} of these tickets ${o.checkedIn === 1 ? "was" : "were"} already used at the gate.` : ""}`,
      label: "Reason (the buyer sees this)",
      button: "Refund in full",
      danger: true,
      min: 3,
      max: 200,
      onSend: async (reason) => {
        await adminApi.refund(o.id, reason);
        await list.reload();
        action.setNote(`${money(o.amountKobo)} is on its way back to ${o.user.name}.`);
      },
    });

  const retry = (o: AdminOrder) =>
    action.run(o.id, async () => {
      await adminApi.refund(o.id, "Retry");
      await list.reload();
      return "Asked the payment hub again.";
    });

  const label = (status: string) => list.data?.tabs.find((t) => t.value === status)?.label ?? status;
  return (
    <>
      <AdminList
        list={list}
        rows={list.data?.orders ?? []}
        action={action}
        search="Reference, email, name or event"
        empty={list.tab === "ASKED" && !list.query.trim() ? { title: "No refund requests", body: "When a buyer asks for their money back, it shows up here." } : { title: "No orders found", body: "Try another tab or search." }}
        render={(o) => (
          <Order
            order={o}
            status={label(o.status)}
            busy={action.busy}
            onApprove={() => void approve(o)}
            onDecline={() => decline(o)}
            onRefund={() => refund(o)}
            onRetry={() => void retry(o)}
          />
        )}
      />
      <QuestionSheet question={question} onClose={() => setQuestion(null)} />
    </>
  );
}

type Actions = { onApprove: () => void; onDecline: () => void; onRefund: () => void; onRetry: () => void };
function Order({ order: o, status, busy, onApprove, onDecline, onRefund, onRetry }: { order: AdminOrder; status: string; busy: string | null } & Actions) {
  const router = useRouter();
  const off = busy !== null;
  return (
    <Row style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", gap: space.md }}>
        <Text style={{ flex: 1, fontFamily: fonts.semibold, lineHeight: 21 }}>{`${o.quantity} × ${o.ticketType} · ${o.event.title}`}</Text>
        <Text style={{ fontFamily: fonts.bold }}>{money(o.amountKobo)}</Text>
      </View>
      <Badge label={o.refundStuck ? `${status}: the payment hub didn't accept it yet` : status} tone={TONE[o.status] ?? "info"} />
      <Muted style={styles.small} selectable>{`${o.user.name} · ${o.user.email}`}</Muted>
      <Muted style={styles.small} selectable>{`${o.reference} · ${eventDate(o.createdAt)} · ${plural(o.tickets, "ticket")} issued`}</Muted>
      {o.refundReason ? <Muted style={styles.small}>{`Refund reason: ${o.refundReason}`}</Muted> : null}

      {o.ask ? (
        <View style={{ gap: space.sm, marginTop: 4 }}>
          <Notice tone="warning">{`Asked for a refund${o.ask.at ? ` ${eventDate(o.ask.at)}` : ""}: ${o.ask.reason ?? ""}\nEvent starts ${eventDate(o.event.startsAt)}`}</Notice>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Button title="Approve refund" accessibilityLabel={`Approve ${o.user.name}'s refund`} onPress={onApprove} loading={busy === o.id} disabled={off} style={styles.half} />
            <Button title="Decline" accessibilityLabel={`Decline ${o.user.name}'s refund`} variant="danger" onPress={onDecline} disabled={off} style={styles.half} />
          </View>
        </View>
      ) : null}
      <View style={styles.wrap}>
        {o.refundStuck ? <SmallButton icon="refresh-outline" title={busy === o.id ? "Trying…" : "Retry refund"} label={`Retry ${o.user.name}'s refund`} onPress={onRetry} disabled={off} /> : null}
        {o.status === "PAID" && !o.ask ? <SmallButton icon="return-down-back-outline" title="Refund" label={`Refund ${o.user.name}, ${o.reference}`} danger onPress={onRefund} disabled={off} /> : null}
        <SmallButton icon="calendar-outline" title="Event" label={`Open ${o.event.title}`} onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: o.event.slug } })} />
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  small: { fontSize: 13, lineHeight: 18 },
  half: { flex: 1, minHeight: 44 },
});
