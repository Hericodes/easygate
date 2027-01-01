import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { ToolPage } from "../../../components/ToolPage";
import { Button, Card, Field, Muted, Text } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { organizerApi } from "../../../lib/organizer-api";
import type { DoorStaff } from "../../../lib/organizer-types";
import { colors, fonts, space } from "../../../theme";

/** People who can scan tickets at the gate for this event. */
export default function DoorStaffScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, organizerApi.staff);
  const action = useAction();
  const [email, setEmail] = useState("");

  const add = () =>
    action.run("add", async () => {
      const { staff } = await organizerApi.addStaff(id, email.trim());
      setEmail("");
      await tool.reload();
      return `${staff.user.name} can scan tickets now. They'll find the event under Scan tickets in their app.`;
    });

  const remove = async ({ user }: DoorStaff) => {
    if (!(await ask(`Remove ${user.name}?`, "They won't be able to scan tickets for this event any more.", "Remove"))) return;
    await action.run(user.id, async () => {
      await organizerApi.removeStaff(id, user.id);
      await tool.reload();
    });
  };

  return (
    <ToolPage tool={tool} intro="Friends who scan tickets at the gate. They only get the scanner for this event, not your sales or guests' emails.">
      {({ staff }) => (
        <>
          <Card style={{ gap: space.md }}>
            <Field
              label="Their Look4Event email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              hint="They need a Look4Event account first."
            />
            <Button
              title="Add door staff"
              onPress={() => void add()}
              loading={action.busy === "add"}
              disabled={!email.includes("@") || action.busy !== null}
              icon={<Ionicons name="person-add-outline" size={17} color={colors.white} />}
            />
          </Card>
          <Toast action={action} />
          {staff.length === 0 ? <Muted style={{ textAlign: "center" }}>Nobody yet. You can always scan yourself.</Muted> : null}
          {staff.map((s) => (
            <Card key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: fonts.semibold }}>{s.user.name}</Text>
                <Muted style={{ fontSize: 13 }}>{s.user.email}</Muted>
              </View>
              <SmallButton title="Remove" danger onPress={() => remove(s)} disabled={action.busy !== null} label={`Remove ${s.user.name}`} />
            </Card>
          ))}
        </>
      )}
    </ToolPage>
  );
}
