import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Avatar } from "../../../components/Avatar";
import { ToolPage } from "../../../components/ToolPage";
import { openOutside } from "../../../components/WebPage";
import { Badge, Button, Card, Muted, Text, Title } from "../../../components/ui";
import { useEventTool } from "../../../hooks/useEventTool";
import { dateParts } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import type { GuestPreview } from "../../../lib/organizer-types";
import { colors, fonts, space } from "../../../theme";

/** What a registered guest's page looks like now, for the organizer. */
export default function GuestPreviewScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, organizerApi.guestPreview);
  return (
    <ToolPage tool={tool} intro="This is what guests see right now after they register. Items you've scheduled show as locked until their time. Each guest has their own private link, sent to their email.">
      {(page) => {
        const { event, organizer, materials } = page;
        const start = dateParts(event.startsAt);
        const end = event.endsAt ? dateParts(event.endsAt) : null;
        return (
          <>
            <Card style={{ gap: space.lg, borderStyle: "dashed", borderColor: colors.brand }}>
              <Badge label="You're registered" tone="success" />
              <Title size={27} style={{ fontFamily: fonts.displayRegular }}>
                {event.title}
              </Title>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <Avatar name={organizer.name} url={organizer.avatarUrl} size={32} />
                <Muted>{`by ${organizer.name}`}</Muted>
              </View>
              <View style={{ gap: 2 }}>
                <Text style={{ fontFamily: fonts.semibold }}>{`${start.weekday}, ${start.day} ${start.month} ${start.year}`}</Text>
                <Muted>{`${end ? `${start.time} – ${end.time}` : `Starts at ${start.time}`} (Nigerian time) · Online`}</Muted>
              </View>
              <Joining page={page} />
            </Card>
            {materials.length ? (
              <View style={{ gap: space.md }}>
                <Title size={20}>From the organizer</Title>
                {materials.map((m) => (
                  <Card key={m.id} style={{ flexDirection: "row", gap: space.md }}>
                    <Ionicons name={!m.released ? "lock-closed-outline" : m.kind === "LINK" ? "link-outline" : "document-text-outline"} size={21} color={colors.muted} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ fontFamily: fonts.semibold }}>{m.title}</Text>
                      {m.note ? <Muted style={{ fontSize: 13 }}>{m.note}</Muted> : null}
                      {!m.released ? <Text style={{ color: colors.warning, fontSize: 14 }}>{m.opens}</Text> : m.kind === "NOTE" ? <Text style={{ lineHeight: 21 }}>{m.text}</Text> : <Muted style={{ fontSize: 13 }}>{m.kind === "LINK" ? m.url : `Download · ${m.fileLabel}`}</Muted>}
                    </View>
                  </Card>
                ))}
              </View>
            ) : null}
            <View style={{ gap: space.sm }}>
              <Title size={20}>About this event</Title>
              <Text style={{ lineHeight: 22 }}>{event.description}</Text>
            </View>
          </>
        );
      }}
    </ToolPage>
  );
}

/** Join meeting and Add to calendar, or why there's nothing to join. */
function Joining({ page: { state, event, meetingUrl, calendarUrl, guest } }: { page: GuestPreview }) {
  if (state !== "upcoming") {
    return (
      <View style={{ gap: 3 }}>
        <Title size={19}>{state === "cancelled" ? "This event has been cancelled" : "This event has ended"}</Title>
        <Muted>{state === "cancelled" ? (event.cancelReason ?? "The organizer called it off.") : "Thanks for registering."}</Muted>
      </View>
    );
  }
  return (
    <View style={{ gap: space.md }}>
      {meetingUrl ? (
        <Button title="Join meeting" onPress={() => openOutside(meetingUrl)} icon={<Ionicons name="videocam-outline" size={19} color={colors.white} />} />
      ) : (
        <Muted>The organizer hasn't added the meeting link yet. It will appear here; check back closer to the time.</Muted>
      )}
      <Button title="Add to calendar" variant="secondary" onPress={() => openOutside(calendarUrl)} icon={<Ionicons name="calendar-outline" size={18} color={colors.ink} />} />
      <Muted style={{ fontSize: 13 }}>{`Registered as ${guest.name} · ${guest.email}`}</Muted>
      <Muted style={{ fontSize: 13 }}>This page is just for you. Don't share its link: anyone with it can see the meeting link.</Muted>
    </View>
  );
}
