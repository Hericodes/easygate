import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AdminList, Row } from "../../components/AdminList";
import { QuestionSheet, type Question } from "../../components/QuestionSheet";
import { SmallButton } from "../../components/SmallButton";
import { Thumb } from "../../components/Thumb";
import { Badge, Button, Muted, Notice, Text, Title } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useAdminList } from "../../hooks/useAdminList";
import { adminApi } from "../../lib/admin-api";
import type { AdminEvent } from "../../lib/admin-types";
import { ask } from "../../lib/ask";
import { eventStatus } from "../../lib/event-status";
import { eventDate, naira, plural, timeAgo } from "../../lib/format";
import { organizerApi } from "../../lib/organizer-api";
import { categoryMeta, colors, fonts, radius, space } from "../../theme";

const WHO_CAN_COME = { PUBLIC: "", CODE: " · Code needed", PRIVATE: " · Private (invite only)" };

/** Events to approve or refuse, and every other event: take one down, or cancel it and refund everyone. */
export default function AdminEventsScreen() {
  const params = useLocalSearchParams<{ tab?: string; q?: string }>();
  const list = useAdminList(adminApi.events, params);
  const action = useAction();
  const [question, setQuestion] = useState<Question | null>(null);

  const approve = async (e: AdminEvent) => {
    const recheck = e.status === "APPROVED";
    if (!recheck && !(await ask(`Approve ${e.title}?`, "It goes live straight away and we tell the organizer.", "Approve", { danger: false }))) return;
    await action.run(e.id, async () => {
      await adminApi.reviewEvent(e.id, "APPROVE");
      await list.reload();
      return recheck ? `${e.title} is marked as checked.` : `${e.title} is live. We've told the organizer.`;
    });
  };

  const refuse = (e: AdminEvent) => {
    const live = e.status === "APPROVED";
    setQuestion({
      title: live ? "Take it down?" : e.status === "REJECTED" ? "Update the reason" : `Reject ${e.title}?`,
      body:
        live && e.sold > 0
          ? `${plural(e.sold, "ticket")} ${e.sold === 1 ? "has" : "have"} been sold. Taking it down only hides the event: tickets still work and nobody is refunded. To refund everyone, cancel it instead.`
          : undefined,
      label: "Reason (shown to the organizer)",
      button: live ? "Take down" : e.status === "REJECTED" ? "Save" : "Reject",
      danger: true,
      onSend: async (note) => {
        await adminApi.reviewEvent(e.id, "REJECT", note);
        await list.reload();
        action.setNote(live ? `${e.title} is hidden now.` : `${e.title} wasn't approved. We've told the organizer.`);
      },
    });
  };

  const cancel = (e: AdminEvent) =>
    setQuestion({
      title: `Cancel ${e.title}?`,
      body: `Cancelling stops sales, voids every ticket and refunds ${e.sold > 0 ? `all ${plural(e.sold, "sold ticket")}` : "all buyers"} in full. Everyone is emailed. This can't be undone.`,
      label: "Reason (ticket holders see this)",
      button: "Cancel and refund everyone",
      danger: true,
      min: 5,
      onSend: async (reason) => {
        await organizerApi.cancel(e.id, reason);
        await list.reload();
        action.setNote(`${e.title} is cancelled, and everyone who paid is being refunded.`);
      },
    });

  const waiting = list.tab === "PENDING";
  return (
    <>
      <AdminList
        list={list}
        rows={list.data?.events ?? []}
        action={action}
        search="Search events"
        empty={
          waiting && !list.query.trim()
            ? { title: "No events waiting", body: "When organizers submit new events, they'll appear here for review." }
            : { title: "No events here", body: "Try another tab or search." }
        }
        render={(e) => <Event event={e} busy={action.busy} onApprove={() => void approve(e)} onRefuse={() => refuse(e)} onCancel={() => cancel(e)} />}
      />
      <QuestionSheet question={question} onClose={() => setQuestion(null)} />
    </>
  );
}

function Event({ event: e, busy, onApprove, onRefuse, onCancel }: { event: AdminEvent; busy: string | null; onApprove: () => void; onRefuse: () => void; onCancel: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const status = eventStatus(e);
  const live = e.status === "APPROVED";
  const off = busy !== null;
  return (
    <Row>
      <View style={{ flexDirection: "row", gap: 14 }}>
        <Thumb title={e.title} category={e.category} imageUrl={e.imageUrl} style={{ width: 88, minHeight: 110 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.wrap}>
            <Badge label={status.label} tone={status.tone} />
            {e.edited && live && !e.cancelled ? <Badge label="Edited since approval" tone="brand" /> : null}
          </View>
          <Title size={20}>{e.title}</Title>
          <Muted style={styles.small}>{`${categoryMeta(e.category).label} · submitted ${timeAgo(e.createdAt)}`}</Muted>
          <Muted style={styles.small}>{`${eventDate(e.startsAt)}\n${e.venue}${WHO_CAN_COME[e.access]}`}</Muted>
        </View>
      </View>
      <Muted style={styles.small} selectable>
        {`By ${e.organizer.name} · ${e.organizer.email}`}
      </Muted>
      <Text style={{ lineHeight: 21 }} numberOfLines={open ? undefined : 3} onPress={() => setOpen(!open)} accessibilityHint={open ? "Shows less" : "Shows the whole description"}>
        {open ? e.description : e.description.replace(/\s+/g, " ")}
      </Text>
      <View style={styles.wrap}>
        {e.ticketTypes.map((t) => (
          <View key={t.id} style={styles.ticket}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 13 }}>{`${t.name} · ${naira(t.priceKobo)} · ${t.sold}/${t.quantity}`}</Text>
          </View>
        ))}
      </View>
      {e.reviewNote ? <Notice tone="danger">{`Reason given: ${e.reviewNote}`}</Notice> : null}
      {e.cancelled ? <Muted>{`Cancelled${e.cancelReason ? `: ${e.cancelReason}` : ""}`}</Muted> : null}

      {!e.cancelled && (!live || e.edited) ? (
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <Button title={live ? "Changes look fine" : "Approve"} accessibilityLabel={live ? `${e.title}: changes look fine` : `Approve ${e.title}`} onPress={onApprove} loading={busy === e.id} disabled={off} style={styles.half} />
          {live ? null : <Button title={e.status === "REJECTED" ? "Update reason" : "Reject"} accessibilityLabel={`Reject ${e.title}`} variant="danger" onPress={onRefuse} disabled={off} style={styles.half} />}
        </View>
      ) : null}
      <View style={styles.wrap}>
        <SmallButton icon="eye-outline" title="Preview page" label={`Preview ${e.title}`} onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: e.slug } })} />
        {live && !e.cancelled ? <SmallButton icon="eye-off-outline" title="Take down" label={`Take down ${e.title}`} danger onPress={onRefuse} disabled={off} /> : null}
        {live && !e.cancelled && !e.ended ? <SmallButton icon="ban-outline" title="Cancel and refund" label={`Cancel and refund ${e.title}`} danger onPress={onCancel} disabled={off} /> : null}
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  small: { fontSize: 13, lineHeight: 19 },
  ticket: { backgroundColor: colors.page, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 4 },
  half: { flex: 1, minHeight: 44 },
});
