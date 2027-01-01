import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Row } from "../../components/AdminList";
import { FormScreen } from "../../components/FormScreen";
import { QuestionSheet, type Question } from "../../components/QuestionSheet";
import { Sheet } from "../../components/Sheet";
import { SmallButton } from "../../components/SmallButton";
import { Stats } from "../../components/Stats";
import { Toast } from "../../components/Toast";
import { Badge, Button, Card, ErrorState, Field, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useApi } from "../../hooks/useApi";
import { adminApi } from "../../lib/admin-api";
import type { AdminPayouts, OrganizerBalance, PastPayout, PayoutRequest } from "../../lib/admin-types";
import { ask } from "../../lib/ask";
import { eventDate, money, plural } from "../../lib/format";
import { copyText } from "../../lib/share";
import { colors, fonts, radius, space } from "../../theme";

const STATUS: Record<string, { label: string; tone: "success" | "danger" | "warning" }> = {
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Declined", tone: "danger" },
  REVERSED: { label: "Returned by bank", tone: "danger" },
};

/**
 * Money held for organizers and the payouts they've asked for. Admins send each one by bank transfer outside the app,
 * then mark it paid here.
 */
export default function AdminPayoutsScreen() {
  const payouts = useApi(adminApi.payouts);
  const { data, error, loading, reload } = payouts;
  const action = useAction();
  const [question, setQuestion] = useState<Question | null>(null);
  const [recording, setRecording] = useState<OrganizerBalance | null>(null);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { stats, requests, recent, organizers, rules } = data;

  /** Saves a decision. If another admin was quicker, the list behind shows what they did. */
  const settle = async (id: string, decision: Parameters<typeof adminApi.settlePayout>[1], done: string) => {
    try {
      await adminApi.settlePayout(id, decision);
      action.setNote(done);
    } finally {
      await reload();
    }
  };

  const markPaid = (p: PayoutRequest) =>
    setQuestion({
      title: `Mark ${money(p.amountKobo)} as paid`,
      body: `Only do this after the money has been sent${p.account ? ` to ${p.account.accountName} · ${p.account.bankName} · ${p.account.accountNumber}` : ""}. The organizer is emailed.`,
      label: "Bank transfer reference",
      button: "Mark paid",
      min: 3,
      max: 100,
      onSend: (reference) => settle(p.id, { action: "paid", reference }, `${money(p.amountKobo)} to ${p.organizer.name} is marked as paid.`),
    });

  const decline = (p: PayoutRequest) =>
    setQuestion({
      title: `Decline ${money(p.amountKobo)}?`,
      body: "The money goes back to the organizer's balance and they're emailed.",
      label: "Why it's declined (the organizer sees this)",
      button: "Decline",
      danger: true,
      min: 5,
      onSend: (reason) => settle(p.id, { action: "decline", reason }, `${p.organizer.name}'s request was declined.`),
    });

  const returned = (p: PastPayout) =>
    setQuestion({
      title: `${money(p.amountKobo)} came back?`,
      body: `Use this if the bank returned the money. It goes back to ${p.organizer}'s balance.`,
      label: "What the bank said",
      button: "Mark as returned",
      danger: true,
      min: 5,
      onSend: (reason) => settle(p.id, { action: "reversed", reason }, `${money(p.amountKobo)} is back in ${p.organizer}'s balance.`),
    });

  const verify = async ({ organizer: o }: PayoutRequest) => {
    if (!(await ask(`Verify ${o.name}?`, `${rules.checklist}\n\nTheir events will go live without review, and they can be paid out.`, "Verify", { danger: false }))) return;
    await action.run(`verify ${o.id}`, async () => {
      await adminApi.verifyOrganizer(o.id, true);
      await reload();
      return `${o.name} is verified. We've told them.`;
    });
  };

  return (
    <>
      <FormScreen pull={payouts}>
        {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}
        <Toast action={action} />

        <View>
          <SectionTitle>{requests.length ? `Payout requests · ${requests.length} to send` : "Payout requests"}</SectionTitle>
          <View style={{ gap: space.md }}>
            {requests.length === 0 ? (
              <Card>
                <Muted>No payout requests waiting.</Muted>
              </Card>
            ) : null}
            {requests.map((p) => (
              <Request key={p.id} request={p} rules={rules} busy={action.busy} onPaid={() => markPaid(p)} onDecline={() => decline(p)} onVerify={() => void verify(p)} />
            ))}
          </View>
        </View>

        <Stats
          items={[
            { label: "Held for organizers", value: money(stats.heldKobo), note: "Keep this much in Avenz Lab's balance for them", icon: "lock-closed-outline" },
            { label: "Withdrawable now", value: money(stats.availableKobo), note: `Ended events, plus ${rules.earlyPercent}% of upcoming sales for verified organizers`, icon: "calendar-outline" },
            { label: "Payout requests", value: money(stats.pendingKobo), note: `${requests.length} waiting for you to send`, icon: "cash-outline" },
            {
              label: "Look4Event fees",
              value: money(stats.serviceFeesKobo + stats.eventFeesKobo),
              note: `${rules.feePercent}% service fees ${money(stats.serviceFeesKobo)} + ${plural(stats.eventFees, "free-event fee")}, before payment processing charges`,
              icon: "trending-up-outline",
            },
          ]}
        />

        <View>
          <SectionTitle>Recent payouts</SectionTitle>
          <Card style={styles.list}>
            {recent.length === 0 ? <Muted style={{ padding: space.lg }}>No payouts yet.</Muted> : null}
            {recent.map((p, i) => {
              const status = STATUS[p.status];
              return (
                <View key={p.id} style={[styles.past, i > 0 && styles.line]}>
                  <View style={{ flexDirection: "row", gap: space.md }}>
                    <Text style={{ flex: 1, fontFamily: fonts.semibold }}>{p.organizer}</Text>
                    <Text style={{ fontFamily: fonts.bold }}>{money(p.amountKobo)}</Text>
                  </View>
                  {status ? <Badge label={status.label} tone={status.tone} /> : null}
                  <Muted style={styles.small} selectable>
                    {[eventDate(p.at), p.reference, p.status === "SUCCESS" ? null : p.failureReason].filter(Boolean).join(" · ")}
                  </Muted>
                  {p.status === "SUCCESS" ? (
                    <View style={{ flexDirection: "row", marginTop: 4 }}>
                      <SmallButton title="Returned by bank" label={`${p.organizer}'s ${money(p.amountKobo)} was returned by the bank`} onPress={() => returned(p)} disabled={action.busy !== null} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>

        <View>
          <SectionTitle>What each organizer is owed</SectionTitle>
          <View style={{ gap: space.md }}>
            {organizers.length === 0 ? (
              <Card>
                <Muted>No earnings yet. Organizers appear here after their first paid ticket sale.</Muted>
              </Card>
            ) : null}
            {organizers.map((o) => (
              <Balance key={o.id} organizer={o} onRecord={() => setRecording(o)} />
            ))}
          </View>
        </View>

        <Muted style={styles.small}>
          Organizers request a payout once an event has ended. Send it by bank transfer from Avenz Lab's account to the account shown, then “Mark paid” with the transfer reference. Use “Record payout” only for money you sent without a request. Held = paid sales minus fees and refunds, minus everything paid out or requested.
        </Muted>
      </FormScreen>

      <QuestionSheet question={question} onClose={() => setQuestion(null)} />
      <Sheet open={recording !== null} title={recording ? `Money sent to ${recording.name}` : ""} onClose={() => setRecording(null)}>
        {recording ? (
          <RecordPayout
            organizer={recording}
            onSaved={async (amount) => {
              await reload();
              action.setNote(`Recorded ${amount} sent to ${recording.name}. We've emailed them.`);
              setRecording(null);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

type RequestProps = { request: PayoutRequest; rules: AdminPayouts["rules"]; busy: string | null; onPaid: () => void; onDecline: () => void; onVerify: () => void };
function Request({ request: p, rules, busy, onPaid, onDecline, onVerify }: RequestProps) {
  const { account, organizer } = p;
  return (
    <Row>
      <View style={{ flexDirection: "row", gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{organizer.name}</Text>
          <Muted style={styles.small} selectable>
            {organizer.email}
          </Muted>
        </View>
        <Title size={24} style={{ fontFamily: fonts.displayRegular }}>
          {money(p.amountKobo)}
        </Title>
      </View>
      <Text style={[styles.small, { color: p.late ? colors.hot : colors.muted }]}>{`Requested ${eventDate(p.createdAt)}${p.late ? ` · over ${rules.promiseHours} hours ago` : ""}`}</Text>

      {account ? (
        <View style={styles.account}>
          <Muted style={styles.small}>Send to</Muted>
          <Text style={{ fontFamily: fonts.semibold }}>{account.accountName}</Text>
          <Text>{account.bankName}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <Text style={styles.number} selectable>
              {account.accountNumber}
            </Text>
            <SmallButton icon="copy-outline" title="Copy" doneTitle="Copied" label={`Copy ${organizer.name}'s account number`} onPress={() => copyText(account.accountNumber)} />
          </View>
          {p.accountChanged ? <Text style={styles.alert}>The bank account changed after this request: check with the organizer before paying.</Text> : null}
        </View>
      ) : (
        <Notice tone="danger">No bank account saved: decline it and ask the organizer to add one.</Notice>
      )}
      {account && p.accountNew ? (
        <Notice tone="danger">{`New bank account, added or changed ${eventDate(account.updatedAt)}. Call the organizer on the number you already have and confirm it before you send the money.`}</Notice>
      ) : null}
      {p.early ? (
        <Notice>{`Part of this is early money (${rules.earlyPercent}% of ticket sales) for events that haven't happened yet. If one is cancelled, its refunds come out of this organizer's next earnings.`}</Notice>
      ) : null}
      {organizer.verified ? null : (
        <Notice tone="warning">
          <Text style={{ color: colors.warning, fontSize: 14, lineHeight: 20 }}>{`Not verified yet: verify before paying. ${rules.checklist}`}</Text>
          <Button title="Verify organizer" accessibilityLabel={`Verify ${organizer.name}`} variant="secondary" onPress={onVerify} loading={busy === `verify ${organizer.id}`} disabled={busy !== null} style={{ minHeight: 44, marginTop: space.md }} />
        </Notice>
      )}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button title="Mark paid" accessibilityLabel={`Mark ${organizer.name}'s payout paid`} onPress={onPaid} disabled={busy !== null || !account || !organizer.verified} style={styles.half} />
        <Button title="Decline" accessibilityLabel={`Decline ${organizer.name}'s payout`} variant="danger" onPress={onDecline} disabled={busy !== null} style={styles.half} />
      </View>
    </Row>
  );
}

function Balance({ organizer: o, onRecord }: { organizer: OrganizerBalance; onRecord: () => void }) {
  const owes = o.balanceKobo < 0;
  return (
    <Row>
      <View style={{ gap: 3 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text style={{ fontFamily: fonts.semibold }}>{o.name}</Text>
          {o.verified === false ? <Badge label="Not verified" tone="warning" /> : null}
        </View>
        {o.email ? <Muted style={styles.small}>{o.email}</Muted> : null}
        <Muted style={[styles.small, !o.account && { color: colors.hot }]} selectable>
          {o.account ? `${o.account.bankName} · ${o.account.accountNumber} · ${o.account.accountName}` : "No bank account yet"}
        </Muted>
      </View>
      <View style={styles.amounts}>
        <Amount label="Earned" kobo={o.earnedKobo} />
        <Amount label="Paid out" kobo={o.paidOutKobo} />
        <Amount label={owes ? "Owes us" : "Held"} kobo={Math.abs(o.balanceKobo)} />
        <Amount label="Withdrawable" kobo={o.availableKobo} />
      </View>
      <View style={{ flexDirection: "row" }}>
        <SmallButton icon="create-outline" title="Record payout" label={`Record a payout to ${o.name}`} onPress={onRecord} />
      </View>
    </Row>
  );
}

const Amount = ({ label, kobo }: { label: string; kobo: number }) => (
  <View style={{ flexBasis: "45%", flexGrow: 1 }} accessible accessibilityLabel={`${label}: ${money(kobo)}`}>
    <Muted style={styles.small}>{label}</Muted>
    <Text style={{ fontFamily: fonts.semibold }}>{money(kobo)}</Text>
  </View>
);

/** Money an admin sent without a request. */
function RecordPayout({ organizer, onSaved }: { organizer: OrganizerBalance; onSaved: (amount: string) => Promise<void> }) {
  const [amount, setAmount] = useState(organizer.availableKobo > 0 ? String(organizer.availableKobo / 100) : "");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const action = useAction();
  const naira = Number(amount.replace(/,/g, ""));

  const save = async () => {
    if (!(await ask(`Record ${money(naira * 100)}?`, `This says you've already sent it to ${organizer.name}. They're emailed.`, "Record", { danger: false }))) return;
    await action.run("save", async () => {
      await adminApi.recordPayout({ organizerId: organizer.id, amountNaira: naira, reference: reference.trim() || undefined, note: note.trim() || undefined });
      await onSaved(money(naira * 100));
    });
  };

  return (
    <>
      <Muted>Use this only for money you sent without a request.</Muted>
      <Field label="Amount (₦)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Field label="Bank reference" value={reference} onChangeText={setReference} maxLength={100} autoCorrect={false} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={300} />
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      <Button title="Save" onPress={() => void save()} loading={action.busy !== null} disabled={!(naira > 0)} />
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  account: { gap: 2, backgroundColor: colors.page, borderRadius: radius.md, padding: space.md },
  number: { fontFamily: fonts.bold, fontSize: 19, letterSpacing: 1 },
  alert: { color: colors.hot, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  half: { flex: 1, minHeight: 44 },
  list: { padding: 0, overflow: "hidden" },
  past: { gap: 4, padding: 14 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  amounts: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
});
