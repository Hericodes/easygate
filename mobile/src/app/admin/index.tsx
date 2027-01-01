import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Menu, MenuRow } from "../../components/Menu";
import { Stats } from "../../components/Stats";
import { Thumb } from "../../components/Thumb";
import { Button, Card, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useAction } from "../../hooks/useAction";
import { useApi } from "../../hooks/useApi";
import { useReloadOnFocus } from "../../hooks/useReloadOnFocus";
import { adminApi } from "../../lib/admin-api";
import type { AdminOverview, EmailCheck } from "../../lib/admin-types";
import { eventDate, money, plural, timeAgo } from "../../lib/format";
import { isSuperAdmin, ROLE_LABEL } from "../../lib/roles";
import { shareCsv } from "../../lib/share";
import { colors, fonts, space } from "../../theme";

const count = (n: number) => n.toLocaleString("en");

/** The admin home: what's waiting for an admin, the headline numbers and the latest payments. */
export default function AdminScreen() {
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, reload } = useApi(adminApi.overview);
  useReloadOnFocus(reload);

  if (loading || !user) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { stats } = data;

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      <Muted>{`Signed in as ${user.name} · ${ROLE_LABEL[user.role]}`}</Muted>
      {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}

      <Areas waiting={data.waiting} />
      <ToReview data={data} />

      <Stats
        items={[
          { label: "Users", value: count(stats.users), note: `${count(stats.newUsers)} new this week`, icon: "people-outline" },
          { label: "Organizers", value: count(stats.organizers), icon: "ribbon-outline" },
          { label: "Live events", value: count(stats.liveEvents), icon: "calendar-outline" },
          { label: "Tickets issued", value: count(stats.tickets), icon: "ticket-outline" },
          { label: "Revenue", value: money(stats.revenueKobo), note: "Paid orders", icon: "cash-outline" },
          { label: "Checked in", value: count(stats.checkedIn), icon: "checkmark-circle-outline" },
        ]}
      />

      <View>
        <SectionTitle>Recent payments</SectionTitle>
        <Card style={styles.list}>
          {data.payments.length === 0 ? <Muted style={{ padding: space.lg }}>No payments yet. Paid orders will show up here.</Muted> : null}
          {data.payments.map((p, i) => (
            <View key={p.id} style={[styles.item, i > 0 && styles.line]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.medium }} numberOfLines={2}>{`${p.user.name} · ${p.quantity} × ${p.event.title}`}</Text>
                {p.paidAt ? <Muted style={{ fontSize: 13 }}>{timeAgo(p.paidAt)}</Muted> : null}
              </View>
              <Text style={{ fontFamily: fonts.semibold }}>{money(p.amountKobo)}</Text>
            </View>
          ))}
        </Card>
      </View>

      <EmailCard email={user.email} />
      {isSuperAdmin(user) ? <PaymentsFile /> : null}
    </ScrollView>
  );
}

/** Every admin page, with how much is waiting there. */
function Areas({ waiting: w }: { waiting: AdminOverview["waiting"] }) {
  const refunds = [w.refundRequests ? `${plural(w.refundRequests, "refund request")}` : "", w.refundsToRetry ? `${plural(w.refundsToRetry, "refund")} to try again` : ""].filter(Boolean).join(" · ");
  return (
    <Menu>
      <MenuRow href="/admin/events" icon="calendar-outline" title="Events" sub={w.events ? `${w.events} waiting for review` : "Nothing to review"} badge={w.events} />
      <MenuRow href="/admin/organizers" icon="ribbon-outline" title="Organizers" sub={w.organizers ? `${w.organizers} waiting for you` : "Who they are, and who's verified"} badge={w.organizers} />
      <MenuRow
        href={w.refundRequests ? "/admin/orders?tab=ASKED" : w.refundsToRetry ? "/admin/orders?tab=REFUND_PENDING" : "/admin/orders"}
        icon="receipt-outline"
        title="Orders and refunds"
        sub={refunds || "Look up any payment"}
        badge={w.refundRequests + w.refundsToRetry}
      />
      <MenuRow href="/admin/payouts" icon="wallet-outline" title="Payouts" sub={w.payoutRequests ? `${w.payoutRequests} to send` : "Nothing to send"} badge={w.payoutRequests} />
      <MenuRow href="/admin/support" icon="help-buoy-outline" title="Help requests" sub={w.help ? `${w.help} waiting for a reply` : "No one waiting"} badge={w.help} />
      <MenuRow href="/admin/users" icon="people-outline" title="Users" sub="Accounts and roles" />
      <MenuRow href="/admin/activity" icon="time-outline" title="Activity" sub="Who did what, and when" />
    </Menu>
  );
}

/** The events and applications that have waited longest. */
function ToReview({ data: { events, applications } }: { data: AdminOverview }) {
  const router = useRouter();
  if (!events.length && !applications.length) return null;
  return (
    <View>
      <SectionTitle>Waiting for review</SectionTitle>
      <Card style={styles.list}>
        {events.map((e, i) => (
          <Pressable key={e.id} onPress={() => router.push("/admin/events")} accessibilityRole="link" style={({ pressed }) => [styles.item, i > 0 && styles.line, pressed && { opacity: 0.6 }]}>
            <Thumb title="" category={e.category} imageUrl={e.imageUrl} style={{ width: 46, height: 46 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.semibold }} numberOfLines={2}>
                {e.title}
              </Text>
              <Muted style={{ fontSize: 13, lineHeight: 18 }}>{`${e.organizer.name} · ${eventDate(e.startsAt)} · submitted ${timeAgo(e.createdAt)}`}</Muted>
            </View>
          </Pressable>
        ))}
        {applications.map((a, i) => (
          <Pressable
            key={a.id}
            onPress={() => router.push("/admin/organizers")}
            accessibilityRole="link"
            style={({ pressed }) => [styles.item, (i > 0 || events.length > 0) && styles.line, pressed && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.semibold }}>{a.orgName}</Text>
              <Muted style={{ fontSize: 13, lineHeight: 18 }}>{`Organizer application · ${a.user.name} · applied ${timeAgo(a.createdAt)}`}</Muted>
            </View>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

/** Sends the admin a test email, and says exactly why if it can't be sent. */
function EmailCard({ email }: { email: string }) {
  const action = useAction();
  const [result, setResult] = useState<EmailCheck | null>(null);
  const send = () => {
    setResult(null);
    return action.run("send", async () => setResult(await adminApi.testEmail()));
  };
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ gap: 4 }}>
        <Title size={19}>Email check</Title>
        <Muted>{`Sends a test email to ${email} and tells you what went wrong if it fails.`}</Muted>
      </View>
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      {result?.ok ? <Notice tone="success">{`The email went out from ${result.from}. Check your inbox and spam folder. If it doesn't arrive in a few minutes, look for it in Resend under Emails.`}</Notice> : null}
      {result?.warning ? <Notice tone="warning">{result.warning}</Notice> : null}
      {result && !result.ok ? <Notice tone="danger">{`The email wasn't sent. ${result.reason ?? ""}\n\nWhat to do: ${result.fix ?? "Try again in a minute."}\n\nSent from: ${result.from}`}</Notice> : null}
      <Button title="Send test email" variant="secondary" onPress={() => void send()} loading={action.busy !== null} style={{ minHeight: 44 }} />
    </Card>
  );
}

/** Super admins: every payment as a file, for Avenz Lab's payment hub. */
function PaymentsFile() {
  const action = useAction();
  const name = `look4event-payments-${new Date().toISOString().slice(0, 10)}.csv`;
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ gap: 4 }}>
        <Title size={19}>Payments for Avenz Lab</Title>
        <Muted>Every paid order and event fee as a CSV file. Avenz Lab imports it into its payment hub, so payments from before the switch can be refunded there too.</Muted>
      </View>
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      <Button title="Get the CSV file" variant="secondary" onPress={() => void action.run("csv", () => shareCsv(adminApi.paymentsCsv, name))} loading={action.busy !== null} style={{ minHeight: 44 }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { padding: 0, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: 14, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
});
