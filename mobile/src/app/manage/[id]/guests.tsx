import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { Messages, ToolIntro } from "../../../components/ToolPage";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Loading, Muted, Notice, Text, Title } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { eventDate, money } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import type { Guest, GuestEmails } from "../../../lib/organizer-types";
import { shareCsv } from "../../../lib/share";
import { colors, fonts, radius, space } from "../../../theme";

const load = async (id: string) => {
  const [{ guests }, emails] = await Promise.all([organizerApi.guests(id), organizerApi.guestEmails(id)]);
  return { guests, emails };
};

/** Who registered for a private or code-only event, and how the emails to them are going. */
export default function GuestsScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { data: tool, setData, error, loading, refreshing, refresh, reload } = useEventTool(id, load);
  const action = useAction();
  const [query, setQuery] = useState("");

  if (loading) return <Loading />;
  if (!tool) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { guests, emails } = tool.data;
  const registered = guests.filter((g) => g.status === "CONFIRMED").length;
  const removed = guests.length - registered;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? guests.filter((g) => `${g.name} ${g.email} ${g.phone ?? ""}`.toLowerCase().includes(wanted)) : guests;
  const update = (change: Partial<typeof tool.data>) => setData((now) => now && { ...now, data: { ...now.data, ...change } });

  const resend = (g: Guest) =>
    action.run(g.id, async () => {
      update(await organizerApi.guestAction(id, g.id, "resend"));
      return `Guest link sent to ${g.email}.`;
    });

  const remove = async (g: Guest) => {
    const refund = g.paidKobo > 0 ? ` They paid ${money(g.paidKobo)} and will be refunded in full.` : "";
    if (!(await ask(`Remove ${g.name}?`, `Their guest page stops working straight away and their place frees up.${refund}`, "Remove"))) return;
    await action.run(g.id, async () => {
      update(await organizerApi.guestAction(id, g.id, "remove"));
      return `${g.name} was removed${g.paidKobo > 0 ? " and is being refunded" : ""}.`;
    });
  };

  return (
    <FlatList
      data={shown}
      keyExtractor={(g) => g.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.sm }}>
          <ToolIntro title={tool.overview.event.title} text="Everyone who registered. Removing a guest ends their access straight away. Guests never see each other's details." />
          {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}
          <View style={styles.between}>
            <Text style={{ fontFamily: fonts.semibold }}>{`${registered.toLocaleString("en")} registered${removed ? ` · ${removed} removed` : ""}`}</Text>
            {guests.length ? (
              <SmallButton
                icon="download-outline"
                title={action.busy === "csv" ? "Getting it…" : "Export"}
                label="Export the guest list as a spreadsheet"
                onPress={() => action.run("csv", () => shareCsv(organizerApi.guestsCsv(id), `${tool.overview.event.slug}-guests.csv`))}
                disabled={action.busy !== null}
              />
            ) : null}
          </View>
          {guests.length > 5 ? <Field label="Find a guest" value={query} onChangeText={setQuery} placeholder="Name, email or phone" autoCapitalize="none" autoCorrect={false} /> : null}
          <Toast action={action} />
        </View>
      }
      ListEmptyComponent={guests.length ? <Muted style={{ textAlign: "center", padding: space.xl }}>{`No guests match “${query.trim()}”.`}</Muted> : <EmptyState title="No one has registered yet" />}
      renderItem={({ item: g }) => (
        <View style={styles.guest}>
          <View style={{ gap: 2 }}>
            <View style={styles.between}>
              <Text style={{ flex: 1, fontFamily: fonts.semibold }}>{g.name}</Text>
              {g.status === "REMOVED" ? <Badge label="Removed" tone="danger" /> : null}
            </View>
            <Muted style={{ fontSize: 13 }} selectable>
              {[g.email, g.phone].filter(Boolean).join(" · ")}
            </Muted>
            <Muted style={{ fontSize: 13 }}>{[`Registered ${eventDate(g.createdAt)}`, g.via, g.paidKobo > 0 ? `paid ${money(g.paidKobo)}` : ""].filter(Boolean).join(" · ")}</Muted>
          </View>
          {g.status === "CONFIRMED" ? (
            <View style={styles.buttons}>
              <SmallButton icon="send-outline" title="Resend link" onPress={() => resend(g)} disabled={action.busy !== null} label={`Send ${g.name} their guest link again`} />
              <SmallButton title="Remove" danger onPress={() => remove(g)} disabled={action.busy !== null} label={`Remove ${g.name}`} />
            </View>
          ) : null}
        </View>
      )}
      ListFooterComponent={<Emails eventId={id} emails={emails} onChanged={(fresh) => update({ emails: fresh })} />}
    />
  );
}

/** The emails guests get: how many went out, and any that didn't, with a button to try them again. */
function Emails({ eventId, emails, onChanged }: { eventId: string; emails: GuestEmails; onChanged: (emails: GuestEmails) => void }) {
  const action = useAction();
  const failed = emails.problems.filter((p) => p.status === "FAILED").length;
  const retrying = emails.problems.length - failed;

  const retry = (emailId?: string) =>
    action.run(emailId ?? "all", async () => {
      const { sent, retrying: waiting, failed: bad, summary } = await organizerApi.retryGuestEmails(eventId, emailId);
      onChanged(summary);
      const left = waiting + bad;
      if (left) return `${sent ? `${sent} sent. ` : ""}${left} still didn't go out. We'll keep trying for a while.`;
      return sent ? `Sent ${sent === 1 ? "" : `all ${sent} `}again.` : "Nothing needed sending.";
    });

  return (
    <Card style={{ gap: space.md, marginTop: space.lg }}>
      <Title size={19}>Emails to guests</Title>
      <Muted style={{ fontSize: 13 }}>
        Guests get an email when they register, a reminder a day before and an hour before, and an email if the time or meeting link changes. Emails that don't go through are tried again automatically.
      </Muted>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Number label="Sent" value={emails.sent} />
        <Number label="Waiting" value={emails.waiting} />
        <Number label="Didn't send" value={emails.failed} bad={emails.failed > 0} />
      </View>
      <Messages action={action} />
      {emails.problems.length === 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="checkmark-circle-outline" size={17} color={colors.accent} />
          <Muted>No problems with emails.</Muted>
        </View>
      ) : (
        <>
          <Text style={{ fontFamily: fonts.semibold, color: colors.warning }}>{[failed ? `${failed} didn't send` : "", retrying ? `${retrying} being tried again` : ""].filter(Boolean).join(" · ")}</Text>
          {emails.problems.map((p) => (
            <View key={p.id} style={styles.problem}>
              <Text style={{ fontFamily: fonts.medium }}>{p.guestName}</Text>
              <Muted style={{ fontSize: 13 }}>{p.guestEmail}</Muted>
              <Muted style={{ fontSize: 13 }}>{[p.status === "FAILED" ? "Didn't send" : "Trying again", p.label, eventDate(p.at), p.error].filter(Boolean).join(" · ")}</Muted>
              <View style={[styles.buttons, { marginTop: 4 }]}>
                <SmallButton icon="refresh-outline" title="Try again" onPress={() => retry(p.id)} disabled={action.busy !== null} label={`Try ${p.guestName}'s email again`} />
              </View>
            </View>
          ))}
          <Button title="Try all again" variant="secondary" onPress={() => void retry()} loading={action.busy === "all"} disabled={action.busy !== null} style={{ minHeight: 44 }} />
        </>
      )}
    </Card>
  );
}

function Number({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <View style={[styles.number, bad && { backgroundColor: colors.dangerSoft }]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 18, color: bad ? colors.danger : colors.ink }}>{value.toLocaleString("en")}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  guest: { gap: space.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  number: { flex: 1, alignItems: "center", borderRadius: radius.md, backgroundColor: colors.page, paddingVertical: 10 },
  problem: { gap: 2, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
});
