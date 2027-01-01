import { useLocalSearchParams } from "expo-router";
import { AdminList, Row } from "../../components/AdminList";
import { Muted, Text } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useAdminList } from "../../hooks/useAdminList";
import { adminApi } from "../../lib/admin-api";
import { eventDate } from "../../lib/format";

/** The action log: who approved, refused, refunded, changed a role or recorded a payout, and when. */
export default function AdminActivityScreen() {
  const list = useAdminList(adminApi.activity, useLocalSearchParams<{ tab?: string; q?: string }>());
  return (
    <AdminList
      list={list}
      rows={list.data?.entries ?? []}
      action={useAction()}
      search="Search actions or people"
      empty={list.query.trim() ? { title: "Nothing found", body: "Try a different search." } : { title: "Nothing recorded yet", body: "Approvals, refunds, role changes and payouts are logged here." }}
      end={<Muted style={{ fontSize: 13 }}>Showing the latest 200. Entries can't be edited or deleted.</Muted>}
      render={(e) => (
        <Row style={{ gap: 4 }}>
          <Text style={{ lineHeight: 21 }}>{e.summary}</Text>
          <Muted style={{ fontSize: 13, lineHeight: 18 }}>{`${eventDate(e.createdAt)} · ${e.actor ? `${e.actor.name} · ${e.actor.email}` : "System"}`}</Muted>
        </Row>
      )}
    />
  );
}
