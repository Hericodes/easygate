import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { GetVerified } from "../../components/GetVerified";
import { Menu, MenuRow } from "../../components/Menu";
import { Meter } from "../../components/Meter";
import { PayFee } from "../../components/PayFee";
import { Segments } from "../../components/Segments";
import { ShareSheet } from "../../components/ShareSheet";
import { SignInPrompt } from "../../components/SignInPrompt";
import { Stats } from "../../components/Stats";
import { Thumb } from "../../components/Thumb";
import { Badge, Button, Card, EmptyState, ErrorState, Loading, Muted, Notice, SectionTitle, Text, Title } from "../../components/ui";
import { useAuth } from "../../context/auth";
import { useApi } from "../../hooks/useApi";
import { useReloadOnFocus } from "../../hooks/useReloadOnFocus";
import { eventStatus } from "../../lib/event-status";
import { eventDate, hasEnded, money, plural, soonLabel } from "../../lib/format";
import { organizerApi } from "../../lib/organizer-api";
import type { Dashboard, DashboardEvent } from "../../lib/organizer-types";
import { isOrganizer } from "../../lib/roles";
import type { User } from "../../lib/types";
import { categoryMeta, colors, fonts, radius, space } from "../../theme";

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  if (!user) return <SignInPrompt title="Host on Look4Event" body="Log in to see your events, sales and earnings." />;
  if (!isOrganizer(user)) {
    return <EmptyState title="Host an event" body="Anyone can sell tickets on Look4Event. Set up in a minute." action={<Button title="Start hosting" onPress={() => router.push("/host")} />} />;
  }
  return <OrganizerHome key={user.id} user={user} />;
}

/** "Happening now", "Today", "Tomorrow" or "in 5 days". */
function whenLabel(startsAt: string) {
  const left = new Date(startsAt).getTime() - Date.now();
  if (left <= 0) return "Happening now";
  const soon = soonLabel(startsAt);
  return soon === "Today" || soon === "Tomorrow" ? soon : `in ${Math.max(2, Math.ceil(left / 864e5))} days`;
}

const STAGES = ["upcoming", "review", "past"] as const;
type Stage = (typeof STAGES)[number];
const STAGE: Record<Stage, { label: string; empty: string }> = {
  upcoming: { label: "Upcoming", empty: "No live upcoming events." },
  review: { label: "In review", empty: "Nothing waiting for review." },
  past: { label: "Past", empty: "No past events yet." },
};

/**
 * The organizer's home, as on the website: what needs doing, the next event, money and this week, then their events
 * by stage. Each event's own tools are on its page.
 */
function OrganizerHome({ user }: { user: User }) {
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(organizerApi.dashboard);
  useReloadOnFocus(reload);
  const [picked, setPicked] = useState<Stage | null>(null);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { upcoming, review, past, balance, week } = data;
  const firstName = user.name.split(" ")[0];
  const page = (children: ReactNode) => (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}
      {children}
    </ScrollView>
  );

  if (upcoming.length + review.length + past.length === 0) return page(<FirstEvent name={firstName} data={data} onAsked={reload} />);

  const stage = picked ?? (upcoming.length || !review.length ? "upcoming" : "review");
  const next = upcoming[0];

  return page(
    <>
      <View style={{ gap: space.md }}>
        <View style={{ gap: 2 }}>
          <Title size={30} style={{ fontFamily: fonts.displayRegular }}>
            Hi {firstName}
          </Title>
          <Muted>{[plural(upcoming.length, "upcoming event"), review.length ? `${review.length} in review` : ""].filter(Boolean).join(" · ")}</Muted>
        </View>
        <Button title="Create event" onPress={() => router.push("/manage/new")} icon={<Ionicons name="add" size={20} color={colors.white} />} />
      </View>

      <NeedsYou data={data} onChanged={reload} />

      {next ? <NextUp event={next} /> : null}

      <View style={{ gap: space.md }}>
        <Stats
          items={[
            { label: "Ready to withdraw", value: money(balance.availableKobo), icon: "wallet-outline", note: `${money(balance.earnedKobo)} earned in all` },
            {
              label: "Last 7 days",
              value: plural(week.tickets, "ticket"),
              icon: "trending-up-outline",
              note: week.tickets ? `${money(week.earnedKobo)} earned` : "No sales yet. Share your events to get going.",
            },
          ]}
        />
        {balance.lockedKobo > 0 ? <Muted style={{ fontSize: 13 }}>{`${money(balance.lockedKobo)} more unlocks after your upcoming events.`}</Muted> : null}
        <Menu>
          <MenuRow href="/earnings" icon="cash-outline" title="Earnings and withdrawals" sub="Withdraw, and where each payment is" />
        </Menu>
      </View>

      <View style={{ gap: space.md }}>
        <Title size={22}>Your events</Title>
        <Segments value={stage} onChange={setPicked} options={STAGES.map((s) => ({ value: s, label: STAGE[s].label, count: data[s].length }))} />
        {data[stage].length ? data[stage].map((e) => <EventRow key={e.id} event={e} />) : <Muted style={{ textAlign: "center", paddingVertical: space.xl }}>{STAGE[stage].empty}</Muted>}
      </View>

      <Menu>
        <MenuRow href={{ pathname: "/organizer/[id]", params: { id: user.id } }} icon="person-circle-outline" title="Your public page" sub="What people see about you and your events" />
        <MenuRow href="/scan" icon="scan-outline" title="Scan tickets" sub="Check guests in at the gate" />
        <MenuRow href={{ pathname: "/web", params: { path: "/help", title: "Help" } }} icon="help-circle-outline" title="Help" />
      </Menu>
    </>,
  );
}

/** Things only the organizer can move forward, most urgent first. */
function NeedsYou({ data, onChanged }: { data: Dashboard; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const today = data.upcoming.filter((e) => ["Today", "Happening now"].includes(whenLabel(e.startsAt)));
  const unpaid = data.review.filter((e) => e.status === "UNPAID");
  const rejected = data.review.filter((e) => e.status === "REJECTED");
  if (!today.length && !unpaid.length && !rejected.length && !data.canWithdraw && !data.verification) return null;

  return (
    <View>
      <SectionTitle>Needs you</SectionTitle>
      <View style={{ gap: space.md }}>
        {today.map((e) => {
          const when = whenLabel(e.startsAt) === "Today" ? "today" : "on now";
          return e.access === "PUBLIC" ? (
            <Todo key={e.id} bold={e.title} text={` is ${when}. Scan tickets at the gate.`}>
              <Button
                title="Scan tickets"
                onPress={() => router.push({ pathname: "/scanner/[eventId]", params: { eventId: e.id, title: e.title } })}
                icon={<Ionicons name="scan-outline" size={17} color={colors.white} />}
                style={{ minHeight: 44 }}
              />
            </Todo>
          ) : (
            <Todo key={e.id} bold={e.title} text={` is ${when}. Guests join from their guest page.`}>
              <Button title="Check guest page" onPress={() => router.push({ pathname: "/manage/[id]/guest-preview", params: { id: e.id } })} style={{ minHeight: 44 }} />
            </Todo>
          );
        })}
        {unpaid.map((e) => (
          <Todo key={e.id} bold={e.title} text={` isn't live yet. ${e.access === "PUBLIC" ? "Free events cost" : "Hosting it costs"} ${money(e.hostingFeeKobo)}.`}>
            <PayFee eventId={e.id} label={`Pay ${money(e.hostingFeeKobo)}`} style={{ minHeight: 44 }} />
          </Todo>
        ))}
        {rejected.map((e) => (
          <Todo key={e.id} bold={e.title} text={` wasn't approved${e.reviewNote ? `: ${e.reviewNote}` : "."}`}>
            <Button
              title="Fix it"
              onPress={() => router.push({ pathname: "/manage/[id]/edit", params: { id: e.id } })}
              icon={<Ionicons name="pencil-outline" size={16} color={colors.white} />}
              style={{ minHeight: 44 }}
            />
          </Todo>
        ))}
        {data.canWithdraw ? (
          <Todo bold={money(data.balance.availableKobo)} text=" is ready to withdraw to your bank.">
            <Button title="Withdraw" onPress={() => router.push("/earnings")} style={{ minHeight: 44 }} />
          </Todo>
        ) : null}
        {data.verification ? <GetVerified verification={data.verification} onAsked={onChanged} /> : null}
      </View>
    </View>
  );
}

function Todo({ bold, text, children }: { bold: string; text: string; children: ReactNode }) {
  return (
    <Card style={{ gap: space.md }}>
      <Text style={{ lineHeight: 21 }}>
        <Text style={{ fontFamily: fonts.semibold }}>{bold}</Text>
        {text}
      </Text>
      {children}
    </Card>
  );
}

const soldOf = (e: DashboardEvent) => `${e.sold.toLocaleString("en")} / ${e.capacity.toLocaleString("en")} sold`;

/** The soonest live event, with its sales and the actions organizers use most. */
function NextUp({ event: e }: { event: DashboardEvent }) {
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const open = () => router.push({ pathname: "/manage/[id]", params: { id: e.id } });
  return (
    <Card style={{ gap: space.md }}>
      <Pressable onPress={open} style={{ flexDirection: "row", gap: 14 }} accessibilityRole="link" accessibilityLabel={`Next up: ${e.title}, ${eventDate(e.startsAt)}`}>
        <Thumb title={e.title} category={e.category} imageUrl={e.imageUrl} style={{ width: 84, minHeight: 105 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.eyebrow}>Next up · {whenLabel(e.startsAt)}</Text>
          <Title size={20} numberOfLines={3}>
            {e.title}
          </Title>
          <Muted style={{ fontSize: 13 }}>{`${eventDate(e.startsAt)} · ${e.venue}`}</Muted>
        </View>
      </Pressable>
      <View style={{ gap: 6 }}>
        <View style={styles.between}>
          <Muted style={{ flex: 1, fontSize: 13 }}>{`${soldOf(e)}${e.soldThisWeek ? ` · +${e.soldThisWeek.toLocaleString("en")} this week` : ""}`}</Muted>
          <Text style={{ fontFamily: fonts.semibold }}>{money(e.earnedKobo)}</Text>
        </View>
        <Meter value={e.sold} max={e.capacity} label="Sold" />
      </View>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        {e.access !== "PRIVATE" ? <Button title="Share" variant="secondary" onPress={() => setSharing(true)} style={styles.half} /> : null}
        {e.access === "PUBLIC" ? (
          <Button title="Scan tickets" variant="secondary" onPress={() => router.push({ pathname: "/scanner/[eventId]", params: { eventId: e.id, title: e.title } })} style={styles.half} />
        ) : (
          <Button
            title={e.access === "CODE" ? "Access codes" : "Invite links"}
            variant="secondary"
            onPress={() => router.push({ pathname: "/manage/[id]/access", params: { id: e.id } })}
            style={styles.half}
          />
        )}
      </View>
      <Button title="Manage event" onPress={open} style={{ minHeight: 46 }} />
      <ShareSheet event={e} open={sharing} onClose={() => setSharing(false)} />
    </Card>
  );
}

function EventRow({ event: e }: { event: DashboardEvent }) {
  const status = eventStatus({ status: e.status, cancelled: Boolean(e.cancelledAt), ended: hasEnded(e) });
  return (
    <Link href={{ pathname: "/manage/[id]", params: { id: e.id } }} asChild>
      <Pressable style={styles.row} accessibilityRole="link" accessibilityLabel={`${e.title}, ${status.label}, ${eventDate(e.startsAt)}, ${soldOf(e)}`}>
        <Thumb title={e.title} category={e.category} imageUrl={e.imageUrl} style={{ width: 62, minHeight: 78 }} />
        <View style={{ flex: 1, gap: 5 }}>
          <View style={styles.between}>
            <Text style={[styles.eyebrow, { color: categoryMeta(e.category).color }]}>{categoryMeta(e.category).label}</Text>
            <Badge label={status.label} tone={status.tone} />
          </View>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 16 }} numberOfLines={2}>
            {e.title}
          </Text>
          <Muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{`${eventDate(e.startsAt)} · ${e.venue}`}</Muted>
          <View style={styles.between}>
            <Muted style={{ fontSize: 13 }}>{soldOf(e)}</Muted>
            <Text style={{ fontFamily: fonts.medium, fontSize: 14 }}>{money(e.earnedKobo)}</Text>
          </View>
          <Meter value={e.sold} max={e.capacity} label="Sold" />
        </View>
      </Pressable>
    </Link>
  );
}

const STEPS = [
  { icon: "add-circle-outline", title: "Create your event", text: "Add a flyer, the date and venue, and your ticket prices." },
  { icon: "share-social-outline", title: "Share it", text: "Post your event link on WhatsApp, Instagram and your class groups." },
  { icon: "scan-outline", title: "Scan at the gate", text: "Buyers get QR tickets. Scan them with your phone on the day." },
] as const;

/** A new organizer with no events: one clear next step. */
function FirstEvent({ name, data, onAsked }: { name: string; data: Dashboard; onAsked: () => Promise<void> }) {
  const router = useRouter();
  return (
    <>
      <View style={{ gap: 4 }}>
        <Title size={30} style={{ fontFamily: fonts.displayRegular }}>
          Welcome, {name}
        </Title>
        <Muted>Here's how hosting on Look4Event works.</Muted>
      </View>
      <Card style={{ gap: space.lg }}>
        {STEPS.map((s, i) => (
          <View key={s.title} style={{ flexDirection: "row", gap: space.md }}>
            <Ionicons name={s.icon} size={24} color={colors.brandDark} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold }}>{`${i + 1}. ${s.title}`}</Text>
              <Muted>{s.text}</Muted>
            </View>
          </View>
        ))}
        <Button title="Create your first event" onPress={() => router.push("/manage/new")} icon={<Ionicons name="add" size={20} color={colors.white} />} />
      </Card>
      {data.verification ? <GetVerified verification={data.verification} onAsked={onAsked} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  eyebrow: { flexShrink: 1, color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  half: { flex: 1, minHeight: 44, paddingHorizontal: space.sm },
  row: { flexDirection: "row", gap: space.md, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.md },
});
