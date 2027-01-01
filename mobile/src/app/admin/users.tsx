import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AdminList, Row } from "../../components/AdminList";
import { Avatar } from "../../components/Avatar";
import { Pick } from "../../components/Pick";
import { Sheet } from "../../components/Sheet";
import { SmallButton } from "../../components/SmallButton";
import { Badge, Button, Muted, Notice, Text } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { useAdminList } from "../../hooks/useAdminList";
import { adminApi } from "../../lib/admin-api";
import type { AdminUser } from "../../lib/admin-types";
import { ask } from "../../lib/ask";
import { plural, timeAgo } from "../../lib/format";
import { ROLE_LABEL } from "../../lib/roles";
import type { Role } from "../../lib/types";
import { fonts, space } from "../../theme";

const LIMIT = 50; // as many as the server sends
const ROLE_TONE = { STUDENT: "info", ORGANIZER: "brand", ADMIN: "warning", SUPER_ADMIN: "success" } as const;
const ABOUT: Partial<Record<Role, string>> = {
  STUDENT: "Buys tickets and registers for events.",
  ORGANIZER: "Can host events too.",
  ADMIN: "Can review events, organizers and orders, and send payouts.",
};

/** Everyone with an account, and changing what they can do. */
export default function AdminUsersScreen() {
  const list = useAdminList(adminApi.users, useLocalSearchParams<{ tab?: string; q?: string }>());
  const action = useAction();
  const [changing, setChanging] = useState<AdminUser | null>(null);
  const users = list.data?.users ?? [];

  return (
    <>
      <AdminList
        list={list}
        rows={users}
        action={action}
        search="Search name or email"
        top={list.data && !list.data.superAdmin ? <Notice>You can switch accounts between Student and Organizer. Only the super admin can add or remove admins.</Notice> : null}
        empty={{ title: "No accounts found", body: "Try a different search." }}
        end={users.length === LIMIT ? <Muted style={{ textAlign: "center" }}>{`Showing the ${LIMIT} newest matches. Search to find others.`}</Muted> : null}
        render={(u) => (
          <Row style={{ flexDirection: "row", alignItems: "center" }}>
            <Avatar name={u.name} url={u.avatarUrl} size={44} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.wrap}>
                <Text style={{ fontFamily: fonts.semibold }}>{`${u.name}${u.you ? " (you)" : ""}`}</Text>
                <Badge label={ROLE_LABEL[u.role]} tone={ROLE_TONE[u.role]} />
              </View>
              <Muted style={styles.small} selectable>
                {u.email}
              </Muted>
              <Muted style={styles.small}>{`Joined ${timeAgo(u.createdAt)} · ${plural(u.tickets, "ticket")} · ${plural(u.events, "event")}`}</Muted>
              {u.roles ? (
                <View style={{ flexDirection: "row", marginTop: 6 }}>
                  <SmallButton title="Change role" label={`Change ${u.name}'s role`} onPress={() => setChanging(u)} />
                </View>
              ) : null}
            </View>
          </Row>
        )}
      />
      <Sheet open={changing !== null} title={changing ? `${changing.name}'s role` : ""} onClose={() => setChanging(null)}>
        {changing ? (
          <ChangeRole
            user={changing}
            onSaved={async (role) => {
              await list.reload();
              action.setNote(`${changing.name} is now ${role === "STUDENT" ? "a student" : role === "ORGANIZER" ? "an organizer" : "an admin"}.`);
              setChanging(null);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function ChangeRole({ user, onSaved }: { user: AdminUser; onSaved: (role: Role) => Promise<void> }) {
  const [role, setRole] = useState(user.role);
  const action = useAction();
  const save = async () => {
    if (role === "ADMIN" && !(await ask("Make this account an admin?", "Admins can review events, organizers and orders, and send payouts.", "Make admin", { danger: false }))) return;
    await action.run("save", async () => {
      await adminApi.setRole(user.id, role);
      await onSaved(role);
    });
  };
  return (
    <>
      <Muted>{user.email}</Muted>
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
        {user.roles?.map((r) => (
          <Pick key={r} title={ROLE_LABEL[r]} body={ABOUT[r]} on={r === role} onPress={() => setRole(r)} />
        ))}
      </View>
      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      <Button title="Save" onPress={() => void save()} loading={action.busy !== null} disabled={role === user.role} />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  small: { fontSize: 13, lineHeight: 18 },
});
