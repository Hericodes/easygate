import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Menu, MenuRow } from "../../../components/Menu";
import { PayFee } from "../../../components/PayFee";
import { SalesChart } from "../../../components/SalesChart";
import { Stats, type StatItem } from "../../../components/Stats";
import { Thumb } from "../../../components/Thumb";
import { Badge, Button, Card, ErrorState, Loading, Muted, Notice, Text, Title } from "../../../components/ui";
import { useApi } from "../../../hooks/useApi";
import { loadManagedEvent } from "../../../hooks/useEventTool";
import { useReloadOnFocus } from "../../../hooks/useReloadOnFocus";
import { eventStatus } from "../../../lib/event-status";
import { eventDate, money, naira, plural } from "../../../lib/format";
import type { EventOverview } from "../../../lib/organizer-types";
import { colors, fonts, space } from "../../../theme";

const count = (n: number) => n.toLocaleString("en");

/** One of the organizer's events: how it's going, what it's waiting for, and its tools. */
export default function ManageEventScreen() {
  const { id = "", saved } = useLocalSearchParams<{ id: string; saved?: string }>();
  const router = useRouter();
  const { data, error, loading, refreshing, refresh, reload } = useApi(() => loadManagedEvent(id), [id]);
  useReloadOnFocus(reload);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { event, ended } = data;
  const online = event.access !== "PUBLIC";
  const cancelled = Boolean(event.cancelledAt);
  const open = !cancelled && !ended;
  const status = eventStatus({ status: event.status, cancelled, ended });

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />}
    >
      {error ? <Notice tone="warning">{`Couldn't update just now: ${error}`}</Notice> : null}

      <View style={{ gap: space.lg }}>
        <View style={{ flexDirection: "row", gap: 14 }}>
          <Thumb title={event.title} category={event.category} imageUrl={event.imageUrl} style={{ width: 88, minHeight: 110 }} />
          <View style={{ flex: 1, gap: 6 }}>
            <Badge label={status.label} tone={status.tone} />
            <Title size={23}>{event.title}</Title>
            <Muted style={{ fontSize: 13 }}>{`${eventDate(event.startsAt)} · ${online ? "Online" : event.venue}`}</Muted>
            {online ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Ionicons name={event.access === "PRIVATE" ? "lock-closed-outline" : "key-outline"} size={14} color={colors.brandDark} />
                <Text style={{ flex: 1, fontSize: 13, color: colors.brandDark, fontFamily: fonts.medium }}>
                  {event.access === "PRIVATE" ? `Private · ${event.linkMode === "SHARED" ? "shared link" : "personal invite links"}` : "Public + code"}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <Button
            title={event.access === "PRIVATE" ? "Preview page" : "View page"}
            variant="secondary"
            onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: event.slug } })}
            style={styles.action}
          />
          {open ? <Button title="Edit" variant="secondary" onPress={() => router.push({ pathname: "/manage/[id]/edit", params: { id } })} style={styles.action} /> : null}
        </View>
        {!cancelled && !online ? (
          <Button
            title="Scan tickets"
            onPress={() => router.push({ pathname: "/scanner/[eventId]", params: { eventId: id, title: event.title } })}
            icon={<Ionicons name="scan-outline" size={18} color={colors.white} />}
          />
        ) : null}
      </View>

      <State data={data} saved={saved === "1"} />

      <Stats items={online ? guestNumbers(data) : salesNumbers(data)} />

      <Tools id={id} data={data} open={open} />

      {online ? null : (
        <>
          <Card style={{ gap: space.md }}>
            <Title size={19}>Tickets sold per day</Title>
            {data.days.length ? <SalesChart days={data.days} /> : <Muted>No sales yet. Share your event link to get going.</Muted>}
            {data.fromLinks > 0 ? <Muted style={{ fontSize: 13 }}>{`${count(data.fromLinks)} came through your share links.`}</Muted> : null}
          </Card>
          <Card style={{ gap: space.md }}>
            <Title size={19}>Ticket types</Title>
            {event.ticketTypes.map((t) => (
              <View key={t.id} style={styles.type}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: fonts.semibold }}>{t.name}</Text>
                  <Muted style={{ fontSize: 13 }}>{t.priceKobo > 0 ? `${naira(t.priceKobo)} · buyers pay ${naira(t.buyerPriceKobo)}` : "Free"}</Muted>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 14 }}>{`${count(t.sold)} / ${count(t.quantity)} sold`}</Text>
                  {t.held > 0 ? <Muted style={{ fontSize: 12 }}>{`${t.held} being paid for now`}</Muted> : null}
                </View>
              </View>
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

/** What the event is waiting for, or what just happened to it. */
function State({ data, saved }: { data: EventOverview; saved: boolean }) {
  const { event } = data;
  const online = event.access !== "PUBLIC";
  if (event.cancelledAt) {
    const refunds = data.refunds ? `${plural(data.refunds, "order")} refunded or being refunded.` : "";
    return <Notice tone="danger">{["Cancelled.", event.cancelReason, refunds && event.cancelReason ? `· ${refunds}` : refunds].filter(Boolean).join(" ")}</Notice>;
  }
  if (event.status === "UNPAID") {
    return (
      <Card style={{ gap: space.md, backgroundColor: colors.warningSoft, borderColor: colors.warningSoft }}>
        <Text style={{ color: colors.warning, lineHeight: 21 }}>
          <Text style={{ color: colors.warning, fontFamily: fonts.semibold }}>One step left. </Text>
          {online ? `Hosting this event costs ${money(data.feeDueKobo)} (up to ${count(data.guestLimit)} guests). ` : `Free events cost ${money(data.feeDueKobo)} to submit. `}
          {data.liveAfterFee
            ? "After you pay, your event goes live."
            : "After you pay, an admin reviews your event; if it isn't approved you can fix it and resubmit without paying again."}
        </Text>
        <PayFee eventId={event.id} label={`Pay ${money(data.feeDueKobo)} and submit`} />
      </Card>
    );
  }
  if (event.status === "REJECTED") {
    return <Notice tone="danger">{`Not approved. ${event.reviewNote ?? "Contact the Look4Event team for details."} Fix it with Edit to send it back for review.`}</Notice>;
  }
  if (event.status === "PENDING") {
    return (
      <Notice tone="warning">
        {`${saved ? "Saved. It's back with an admin for review." : "Waiting for review. A Look4Event admin checks every new event before students can see it."} We'll tell you when it's live.`}
      </Notice>
    );
  }
  if (!saved) return null;
  return <Notice tone="success">{`Saved. ${online ? "Guests see the changes on their guest page." : "If you changed the date, time or venue, ticket holders have been emailed."}`}</Notice>;
}

const salesNumbers = (o: EventOverview): StatItem[] => [
  { label: "Tickets sold", value: count(o.tickets), icon: "ticket-outline" },
  { label: "Checked in", value: count(o.checkedIn), note: `of ${plural(o.tickets, "ticket")}`, icon: "checkmark-circle-outline" },
  { label: "Paid orders", value: count(o.paidOrders), note: o.grossKobo !== o.earningsKobo ? `buyers paid ${money(o.grossKobo)} incl. service fees` : undefined, icon: "card-outline" },
  { label: "Your earnings", value: money(o.earningsKobo), note: "the full price of every ticket sold", icon: "trending-up-outline" },
];

const REGISTRATION = { open: "Open", closed: "Closed", full: "Full", cancelled: "Cancelled", ended: "Ended" } as const;

const guestNumbers = (o: EventOverview): StatItem[] => [
  { label: "Registered", value: count(o.guests), note: `of ${plural(o.guestLimit, "place")}`, icon: "people-outline" },
  { label: "Places left", value: count(Math.max(0, o.guestLimit - o.guests)), icon: "ticket-outline" },
  {
    label: "Registration",
    value: REGISTRATION[o.registration],
    note: o.registration === "open" && o.event.registrationClosesAt ? `closes ${eventDate(o.event.registrationClosesAt)}` : undefined,
    icon: "globe-outline",
  },
  ...(o.hasPaidTickets ? [{ label: "Your earnings", value: money(o.earningsKobo), note: "the full price of every place sold", icon: "trending-up-outline" as const }] : []),
];

/** Each tool opens its own page, with a line on how it's going. */
function Tools({ id, data: o, open }: { id: string; data: EventOverview; open: boolean }) {
  const { access, linkMode, cancelledAt } = o.event;
  const edit = open ? <MenuRow href={{ pathname: "/manage/[id]/settings", params: { id } }} icon="settings-outline" title="Edit or cancel" sub="Change details, or call the event off" /> : null;
  if (access === "PUBLIC") {
    return (
      <Menu>
        <MenuRow
          href={{ pathname: "/manage/[id]/attendees", params: { id } }}
          icon="people-outline"
          title="Attendees"
          sub={o.tickets ? `${plural(o.tickets, "ticket")} · ${count(o.checkedIn)} checked in` : "No tickets yet"}
        />
        <MenuRow
          href={{ pathname: "/manage/[id]/links", params: { id } }}
          icon="link-outline"
          title="Share links"
          sub={o.links ? `${plural(o.links, "link")} · ${plural(o.fromLinks, "ticket")} from them` : "See where your buyers come from"}
        />
        {open && o.hasPaidTickets ? (
          <MenuRow href={{ pathname: "/manage/[id]/promo", params: { id } }} icon="pricetag-outline" title="Promo codes" sub={o.activePromoCodes ? `${o.activePromoCodes} active` : "Give buyers a discount"} />
        ) : null}
        {cancelledAt ? null : (
          <MenuRow
            href={{ pathname: "/manage/[id]/staff", params: { id } }}
            icon="shield-checkmark-outline"
            title="Door staff"
            sub={o.staff ? `${o.staff} ${o.staff === 1 ? "person" : "people"} can scan tickets` : "Add friends to scan at the gate"}
          />
        )}
        {edit}
      </Menu>
    );
  }
  const accessNote =
    access === "CODE"
      ? o.activeCodes
        ? plural(o.activeCodes, "active code")
        : "Make a code so people can register"
      : linkMode === "SHARED"
        ? "Copy, replace or switch off the shared link"
        : o.invitesOut
          ? `${plural(o.invitesOut, "invite")} not used yet`
          : "Invite guests by email";
  return (
    <Menu>
      <MenuRow
        href={{ pathname: "/manage/[id]/guests", params: { id } }}
        icon="people-outline"
        title="Guests"
        sub={o.guests ? `${count(o.guests)} registered · search, remove, export` : "No one has registered yet"}
      />
      {open ? (
        <MenuRow href={{ pathname: "/manage/[id]/access", params: { id } }} icon={access === "CODE" ? "key-outline" : "link-outline"} title={access === "CODE" ? "Access codes" : "Invite links"} sub={accessNote} />
      ) : null}
      <MenuRow
        href={{ pathname: "/manage/[id]/materials", params: { id } }}
        icon="document-text-outline"
        title="Guest materials"
        sub={o.materials ? `${plural(o.materials, "item")} · slides, links, instructions` : "Share slides, links and instructions"}
      />
      <MenuRow href={{ pathname: "/manage/[id]/guest-preview", params: { id } }} icon="eye-outline" title="Preview guest page" sub="See what registered guests see" />
      {edit}
    </Menu>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, minHeight: 44 },
  type: { flexDirection: "row", alignItems: "center", gap: space.md, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
});
