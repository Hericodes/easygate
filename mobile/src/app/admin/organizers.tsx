import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Row } from "../../components/AdminList";
import { Avatar } from "../../components/Avatar";
import { QuestionSheet, type Question } from "../../components/QuestionSheet";
import { SearchBox } from "../../components/SearchBox";
import { SmallButton } from "../../components/SmallButton";
import { Toast } from "../../components/Toast";
import { Badge, Button, EmptyState, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { openOutside } from "../../components/WebPage";
import { useAction } from "../../hooks/useAction";
import { useApi } from "../../hooks/useApi";
import { adminApi } from "../../lib/admin-api";
import type { AdminApplication, AdminOrganizer } from "../../lib/admin-types";
import { ask } from "../../lib/ask";
import { money, plural, timeAgo } from "../../lib/format";
import { phoneLinks } from "../../lib/links";
import { isOrganizer } from "../../lib/roles";
import { colors, space } from "../../theme";

/**
 * Organizers, those who need an admin first. Anyone can host, so there's nothing to approve: an admin verifies who
 * they are, which lets their events skip review and is needed before they're paid.
 */
export default function AdminOrganizersScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi(adminApi.organizers);
  const action = useAction();
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState<Question | null>(null);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { applications, organizers, unverified, checklist } = data;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? organizers.filter((o) => `${o.orgName} ${o.name} ${o.email} ${o.phone ?? ""}`.toLowerCase().includes(wanted)) : organizers;

  const verify = async (o: AdminOrganizer) => {
    const sure = o.verifiedAt
      ? await ask(`Remove ${o.name}'s verification?`, "Their new events will wait for review again, and they can't be paid until verified again.", "Remove")
      : await ask(`Verify ${o.name}?`, `${checklist}\n\nTheir events will go live without review, and they can be paid out.`, "Verify", { danger: false });
    if (!sure) return;
    await action.run(o.id, async () => {
      await adminApi.verifyOrganizer(o.id, !o.verifiedAt);
      await reload();
      return o.verifiedAt ? `${o.name} isn't verified any more.` : `${o.name} is verified. We've told them.`;
    });
  };

  const approve = (a: AdminApplication) =>
    action.run(a.id, async () => {
      await adminApi.reviewApplication(a.id, "APPROVE");
      await reload();
      return `${a.orgName} can host now. Verify them once you've checked who they are.`;
    });

  const reject = (a: AdminApplication) =>
    setQuestion({
      title: `Reject ${a.orgName}?`,
      label: "Reason (shown to the applicant, optional)",
      button: "Reject",
      danger: true,
      onSend: async (note) => {
        await adminApi.reviewApplication(a.id, "REJECT", note);
        await reload();
        action.setNote(`${a.orgName}'s application was rejected.`);
      },
    });

  return (
    <>
      <FlatList
        data={shown}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Muted>
              {`Anyone can host. Verify an organizer once you've checked who they are: their events then go live without review, and they can be paid. ${checklist}${unverified ? ` ${unverified} not verified yet.` : ""}`}
            </Muted>
            {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}
            <Toast action={action} />
            {applications.length ? <SectionTitle style={styles.section}>Applications from before open hosting</SectionTitle> : null}
            {applications.map((a) => (
              <Application key={a.id} application={a} busy={action.busy} onApprove={() => void approve(a)} onReject={() => reject(a)} />
            ))}
            {applications.length ? <SectionTitle style={styles.section}>Organizers</SectionTitle> : null}
            {organizers.length > 5 ? <SearchBox value={query} onChange={setQuery} placeholder="Name, email or phone" label="Find an organizer" /> : null}
          </View>
        }
        ListEmptyComponent={
          organizers.length ? (
            <EmptyState title="No organizers match" body="Try a different search." />
          ) : (
            <EmptyState title="No organizers yet" body="Anyone can start hosting. Organizers appear here so you can verify them." />
          )
        }
        renderItem={({ item }) => <Organizer organizer={item} busy={action.busy} onVerify={() => void verify(item)} />}
      />
      <QuestionSheet question={question} onClose={() => setQuestion(null)} />
    </>
  );
}

function Application({ application: a, busy, onApprove, onReject }: { application: AdminApplication; busy: string | null; onApprove: () => void; onReject: () => void }) {
  return (
    <Row>
      <View style={styles.head}>
        <Avatar name={a.user.name} url={a.user.avatarUrl} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Title size={19}>{a.orgName}</Title>
          <Muted style={styles.small} selectable>
            {[a.user.name, a.user.email, a.phone, a.socialHandle].filter(Boolean).join(" · ")}
          </Muted>
        </View>
      </View>
      <Text style={{ lineHeight: 21 }}>{`Plans to host: ${a.eventTypes}`}</Text>
      {isOrganizer(a.user) ? <Muted style={{ color: colors.brandDark }}>{`Already has ${a.roleLabel} access. Approving won't change their role.`}</Muted> : null}
      <Muted style={styles.small}>{`Applied ${timeAgo(a.createdAt)} · approving lets them host (not verified)`}</Muted>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button title="Approve" accessibilityLabel={`Approve ${a.orgName}`} onPress={onApprove} loading={busy === a.id} disabled={busy !== null} style={styles.half} />
        <Button title="Reject" accessibilityLabel={`Reject ${a.orgName}`} variant="danger" onPress={onReject} disabled={busy !== null} style={styles.half} />
      </View>
    </Row>
  );
}

function Organizer({ organizer: o, busy, onVerify }: { organizer: AdminOrganizer; busy: string | null; onVerify: () => void }) {
  const router = useRouter();
  const reach = o.phone ? phoneLinks(o.phone) : null;
  return (
    <Row>
      <View style={styles.head}>
        <Avatar name={o.name} url={o.avatarUrl} size={46} />
        <View style={{ flex: 1, gap: 4 }}>
          <Title size={19}>{o.orgName}</Title>
          <View style={styles.wrap}>
            {o.verifiedAt ? <Badge label="Verified" tone="success" /> : <Badge label="Not verified" tone="warning" />}
            {!o.verifiedAt && o.verificationRequestedAt ? <Badge label={`Asked to be verified ${timeAgo(o.verificationRequestedAt)}`} tone="hot" /> : null}
            {o.requestedKobo > 0 ? <Badge label={`Payout requested: ${money(o.requestedKobo)}`} tone="hot" /> : null}
          </View>
        </View>
      </View>
      <Muted style={styles.small} selectable>
        {[o.name, o.email, o.phone, o.socialHandle].filter(Boolean).join(" · ")}
      </Muted>
      {o.eventTypes ? <Text style={{ lineHeight: 21 }}>{`Hosts: ${o.eventTypes}`}</Text> : null}
      {o.message ? <Notice>{`“${o.message}”`}</Notice> : null}
      <Text style={{ lineHeight: 21 }}>{`Bank account: ${o.account ? `${o.account.accountName} · ${o.account.bankName}` : "not added yet"}`}</Text>
      <Muted style={styles.small}>{[plural(o.events, "event"), `started hosting ${timeAgo(o.hostingSince)}`, o.verifiedAt ? `verified ${timeAgo(o.verifiedAt)}` : ""].filter(Boolean).join(" · ")}</Muted>
      {o.verifiedAt ? null : <Button title="Verify organizer" accessibilityLabel={`Verify ${o.name}`} onPress={onVerify} loading={busy === o.id} disabled={busy !== null} style={{ minHeight: 44 }} />}
      <View style={styles.wrap}>
        {reach ? <SmallButton icon="call-outline" title="Call" label={`Call ${o.name}`} onPress={() => openOutside(reach.call)} /> : null}
        {reach ? <SmallButton icon="logo-whatsapp" title="WhatsApp" label={`WhatsApp ${o.name}`} onPress={() => openOutside(reach.whatsApp)} /> : null}
        <SmallButton icon="person-outline" title="Their page" label={`Open ${o.name}'s page`} onPress={() => router.push({ pathname: "/organizer/[id]", params: { id: o.id } })} />
        {o.verifiedAt ? <SmallButton title="Remove verification" label={`Remove ${o.name}'s verification`} danger onPress={onVerify} disabled={busy !== null} /> : null}
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.md, marginBottom: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  small: { fontSize: 13, lineHeight: 19 },
  half: { flex: 1, minHeight: 44 },
});
