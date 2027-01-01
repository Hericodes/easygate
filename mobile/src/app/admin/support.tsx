import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { AdminList, Row } from "../../components/AdminList";
import { SmallButton } from "../../components/SmallButton";
import { Muted, Text } from "../../components/ui";
import { openOutside } from "../../components/WebPage";
import { useAction } from "../../hooks/useAction";
import { useAdminList } from "../../hooks/useAdminList";
import { adminApi } from "../../lib/admin-api";
import type { HelpRequest } from "../../lib/admin-types";
import { eventDate, timeAgo } from "../../lib/format";
import { colors, fonts, space } from "../../theme";

const reply = (r: HelpRequest) => `mailto:${r.email}?subject=${encodeURIComponent("Re: your Look4Event help request")}`;

/** Messages from the Help page. Reply by email, and mark each one done when it's sorted. */
export default function AdminSupportScreen() {
  const router = useRouter();
  const list = useAdminList(adminApi.support, useLocalSearchParams<{ tab?: string }>());
  const action = useAction();

  const move = (r: HelpRequest) =>
    action.run(r.id, async () => {
      const done = r.status === "OPEN";
      await adminApi.setHelpStatus(r.id, done ? "CLOSED" : "OPEN");
      await list.reload();
      return done ? `${r.name}'s message is marked as done.` : `${r.name}'s message is waiting again.`;
    });

  return (
    <AdminList
      list={list}
      rows={list.data?.requests ?? []}
      action={action}
      empty={{ title: list.tab === "OPEN" ? "No one waiting" : "Nothing here", body: "Messages from the Help page appear here." }}
      render={(r) => (
        <Row>
          <View style={{ gap: 3 }}>
            <Muted style={{ fontSize: 13, color: colors.brandDark }}>{`${r.topic} · ${timeAgo(r.createdAt)}`}</Muted>
            <Text style={{ fontFamily: fonts.semibold }}>{r.name}</Text>
            <Muted style={{ fontSize: 13 }} selectable>
              {r.email}
            </Muted>
          </View>
          <Text style={{ lineHeight: 21 }} selectable>
            {r.message}
          </Text>
          {r.closedAt ? <Muted style={{ fontSize: 13 }}>{`Done ${eventDate(r.closedAt)}`}</Muted> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            <SmallButton icon="mail-outline" title="Reply" label={`Reply to ${r.name} by email`} onPress={() => openOutside(reply(r))} />
            <SmallButton
              icon={r.status === "OPEN" ? "checkmark-outline" : "refresh-outline"}
              title={r.status === "OPEN" ? "Mark done" : "Reopen"}
              label={r.status === "OPEN" ? `Mark ${r.name}'s message done` : `Reopen ${r.name}'s message`}
              onPress={() => move(r)}
              disabled={action.busy !== null}
            />
            {r.reference ? (
              <SmallButton icon="receipt-outline" title={`Order ${r.reference}`} onPress={() => router.push({ pathname: "/admin/orders", params: { tab: "ALL", q: r.reference! } })} />
            ) : null}
          </View>
        </Row>
      )}
    />
  );
}
