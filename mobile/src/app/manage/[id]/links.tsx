import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { ToolPage } from "../../../components/ToolPage";
import { Button, Card, Field, Muted, Text, Title } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { money } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import { copyText, shareText } from "../../../lib/share";
import { colors, fonts, space } from "../../../theme";

/** Share links per place they're posted, with the clicks, tickets and earnings each one brought. */
export default function ShareLinksScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, organizerApi.links);
  const action = useAction();
  const [label, setLabel] = useState("");

  const add = () =>
    action.run("add", async () => {
      await organizerApi.addLink(id, label.trim());
      setLabel("");
      await tool.reload();
    });

  const remove = async (linkId: string) => {
    if (!(await ask("Delete this link?", "People who open it will be sent to the events list instead.", "Delete"))) return;
    await action.run(linkId, async () => {
      await organizerApi.deleteLink(id, linkId);
      await tool.reload();
    });
  };

  return (
    <ToolPage tool={tool} intro="Make one link per place you post (Instagram, a WhatsApp group, a friend promoting for you) to see which one brings buyers.">
      {({ links }) => (
        <>
          <Card style={{ gap: space.md }}>
            <Field label="Where will you post it?" value={label} onChangeText={setLabel} maxLength={40} placeholder="e.g. Instagram bio" />
            <Button
              title="Make link"
              onPress={() => void add()}
              loading={action.busy === "add"}
              disabled={!label.trim() || action.busy !== null}
              icon={<Ionicons name="link-outline" size={18} color={colors.white} />}
            />
          </Card>
          <Toast action={action} />
          {links.length === 0 ? <Muted style={{ textAlign: "center" }}>No links yet.</Muted> : null}
          {links.map((l) => (
            <Card key={l.id} style={{ gap: space.md }}>
              <View style={{ gap: 2 }}>
                <Title size={18}>{l.label}</Title>
                <Muted style={{ fontSize: 13 }} selectable>
                  {l.url.replace(/^https?:\/\//, "")}
                </Muted>
              </View>
              <View style={{ flexDirection: "row" }}>
                <Number label="Clicks" value={l.clicks.toLocaleString("en")} />
                <Number label="Tickets" value={l.tickets.toLocaleString("en")} />
                <Number label="You earned" value={money(l.revenueKobo)} />
              </View>
              <View style={styles.buttons}>
                <SmallButton icon="copy-outline" title="Copy" doneTitle="Copied" onPress={() => copyText(l.url)} />
                <SmallButton icon="share-social-outline" title="Share" onPress={() => shareText(l.url)} />
                <SmallButton icon="trash-outline" title="Delete" danger onPress={() => remove(l.id)} disabled={action.busy !== null} />
              </View>
            </Card>
          ))}
        </>
      )}
    </ToolPage>
  );
}

function Number({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 17 }}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
