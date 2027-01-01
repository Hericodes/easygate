import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useLayoutEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { DateTimeField } from "../../../components/DateTimeField";
import { Pick } from "../../../components/Pick";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { ToolPage } from "../../../components/ToolPage";
import { Badge, Button, Card, Field, Muted, Notice, Text, Title } from "../../../components/ui";
import { useAction, type Action } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { API_URL } from "../../../lib/config";
import { eventDate, plural } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import type { AccessCode, AccessState, EventOverview, Invite, SharedLink } from "../../../lib/organizer-types";
import { copyText, eventLink, shareText } from "../../../lib/share";
import { colors, fonts, space } from "../../../theme";

type Mode = "PERSONAL" | "SHARED" | "CODE";
const modeOf = ({ event }: EventOverview): Mode => (event.access === "CODE" ? "CODE" : event.linkMode === "SHARED" ? "SHARED" : "PERSONAL");

const INTRO: Record<Mode, string> = {
  PERSONAL: "Add your guests' emails. Each gets their own link that registers one person. You can cancel or replace any link.",
  SHARED: "One link for everyone you want to invite. Post it in your group chat; switch it off or replace it any time.",
  CODE: "Anyone can see the event page, but only people with a code can register. Give different groups different codes to see who came from where.",
};

/** Sends a change and shows the invites or codes as they are after it. Null if it didn't work. */
type Change = (key: string, change: Record<string, unknown>, done?: (state: AccessState) => string) => Promise<boolean>;
type Props = { change: Change; action: Action };

/** Invite links for a private event, or access codes for a code-only one. */
export default function AccessScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const tool = useEventTool(id, organizerApi.access);
  const action = useAction();
  const mode = tool.data ? modeOf(tool.data.overview) : null;

  useLayoutEffect(() => {
    if (mode) navigation.setOptions({ title: mode === "CODE" ? "Access codes" : "Invite links" });
  }, [navigation, mode]);

  const change: Change = (key, body, done) =>
    action.run(key, async () => {
      const data = await organizerApi.changeAccess(id, body);
      tool.setData((now) => now && { ...now, data });
      return done?.(data);
    });

  return (
    <ToolPage tool={tool} intro={(overview) => INTRO[modeOf(overview)]}>
      {(state, overview) => {
        if (overview.event.cancelledAt || overview.ended) return <Notice>{`This event is ${overview.event.cancelledAt ? "cancelled" : "over"}, so nobody new can register.`}</Notice>;
        if (mode === "CODE") return <AccessCodes codes={state.codes ?? []} slug={overview.event.slug} change={change} action={action} />;
        if (mode === "SHARED") return <OneSharedLink link={state.shared ?? null} change={change} action={action} />;
        return <PersonalInvites invites={state.invites ?? []} change={change} action={action} />;
      }}
    </ToolPage>
  );
}

function PersonalInvites({ invites, change, action }: Props & { invites: Invite[] }) {
  const [emails, setEmails] = useState("");
  const [sendNow, setSendNow] = useState(true);
  const [query, setQuery] = useState("");
  const busy = action.busy !== null;
  const waiting = invites.filter((i) => i.status === "ACTIVE").length;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? invites.filter((i) => i.email.includes(wanted)) : invites;

  const add = async () => {
    const added = await change("add", { kind: "invites", emails, send: sendNow }, ({ added: n = 0, skipped = 0 }) =>
      [n ? `Added ${plural(n, "guest")}${sendNow ? " and emailed their invites" : ""}.` : "No new guests added.", skipped ? `${skipped} ${skipped === 1 ? "was" : "were"} already invited or registered.` : ""].filter(Boolean).join(" "),
    );
    if (added) setEmails("");
  };

  return (
    <>
      <Card style={{ gap: space.md }}>
        <Field
          label="Guests' emails"
          value={emails}
          onChangeText={setEmails}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder={"ada@example.com\nbayo@example.com"}
          hint="Type or paste email addresses: one per line, or separated by commas."
          style={{ minHeight: 100, paddingTop: 12, textAlignVertical: "top" }}
        />
        <Pick many title="Email each guest their invite now" on={sendNow} onPress={() => setSendNow(!sendNow)} />
        <Button title="Add guests" onPress={() => void add()} loading={action.busy === "add"} disabled={busy || !emails.trim()} icon={<Ionicons name="add" size={20} color={colors.white} />} />
        <Muted style={{ fontSize: 13 }}>Each link lets one person register. Opening it doesn't use it up; registering does.</Muted>
      </Card>
      <Toast action={action} />
      <View style={{ gap: 2 }}>
        <Title size={20}>Invites</Title>
        <Muted>{invites.length ? `${invites.length} in all, ${waiting} not used yet` : "No invites yet. Add your guests' emails above."}</Muted>
      </View>
      {invites.length > 8 ? <Field label="Find an invite" value={query} onChangeText={setQuery} placeholder="Email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" /> : null}
      {shown.map((i) => (
        <Card key={i.id} style={{ gap: space.md }}>
          <View style={styles.between}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontFamily: fonts.semibold }}>{i.email}</Text>
              <Muted style={{ fontSize: 13 }}>{i.status === "USED" ? "Has a place" : i.sentAt ? `Invite emailed ${eventDate(i.sentAt)}` : "Not emailed: copy the link and send it yourself"}</Muted>
            </View>
            {i.status === "USED" ? <Badge label="Registered" tone="success" /> : null}
          </View>
          {i.status === "USED" ? null : (
            <View style={styles.buttons}>
              <SmallButton icon="copy-outline" title="Copy link" doneTitle="Copied" onPress={() => copyText(API_URL + i.link)} label={`Copy ${i.email}'s link`} />
              <SmallButton icon="send-outline" title={i.sentAt ? "Resend" : "Email it"} onPress={() => change(i.id, { kind: "invite", inviteId: i.id, action: "resend" }, () => `Invite sent to ${i.email}.`)} disabled={busy} label={`Email ${i.email} their invite`} />
              <SmallButton
                icon="refresh-outline"
                title="Replace"
                disabled={busy}
                label={`Replace ${i.email}'s link`}
                onPress={async () => {
                  if (await ask("Make a new link?", `The link ${i.email} has now stops working.`, "Replace it")) await change(i.id, { kind: "invite", inviteId: i.id, action: "replace" }, () => `${i.email} has a new link. Copy it or send it.`);
                }}
              />
              <SmallButton
                title="Cancel"
                danger
                disabled={busy}
                label={`Cancel ${i.email}'s invite`}
                onPress={async () => {
                  if (await ask("Cancel this invite?", `${i.email}'s link stops working.`, "Cancel the invite", { no: "Keep it" })) await change(i.id, { kind: "invite", inviteId: i.id, action: "cancel" });
                }}
              />
            </View>
          )}
        </Card>
      ))}
    </>
  );
}

function OneSharedLink({ link, change, action }: Props & { link: SharedLink }) {
  const busy = action.busy !== null;
  return (
    <>
      <Notice tone="warning">
        Anyone with this link can see the event and register, including people it's forwarded to. If it gets out, replace it: the old link stops working and guests who registered keep their places.
      </Notice>
      <Toast action={action} />
      {!link ? (
        <Card style={{ gap: space.md }}>
          <Muted>You don't have a shared link yet.</Muted>
          <Button title="Make the shared link" onPress={() => void change("create", { kind: "shared", action: "create" })} loading={busy} />
        </Card>
      ) : (
        <Card style={{ gap: space.md }}>
          <View style={styles.between}>
            <Title size={19}>Shared link</Title>
            <Badge label={link.on ? "On" : "Off"} tone={link.on ? "success" : "info"} />
          </View>
          <Muted style={{ fontSize: 13 }} selectable>
            {(API_URL + link.link).replace(/^https?:\/\//, "")}
          </Muted>
          <View style={styles.buttons}>
            <SmallButton icon="copy-outline" title="Copy link" doneTitle="Copied" onPress={() => copyText(API_URL + link.link)} disabled={!link.on} />
            <SmallButton icon="share-social-outline" title="Share" onPress={() => shareText(API_URL + link.link)} disabled={!link.on} />
            <SmallButton
              icon="refresh-outline"
              title="Replace"
              disabled={busy}
              onPress={async () => {
                if (await ask("Make a new shared link?", "The current one stops working.", "Replace it")) await change("replace", { kind: "shared", action: "replace" }, () => "That's the new link. Share it again with your guests.");
              }}
            />
            <SmallButton title={link.on ? "Switch off" : "Switch on"} danger={link.on} disabled={busy} onPress={() => change("switch", { kind: "shared", action: link.on ? "off" : "on" })} />
          </View>
          {link.on ? null : <Muted style={{ fontSize: 13 }}>Switched off: the link shows “This event is not available”.</Muted>}
        </Card>
      )}
    </>
  );
}

function AccessCodes({ codes, slug, change, action }: Props & { codes: AccessCode[]; slug: string }) {
  const [adding, setAdding] = useState(codes.length === 0);
  const [code, setCode] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const busy = action.busy !== null;

  const add = async () => {
    if (!(await change("add", { kind: "code", code: code || null, maxUses: maxUses || null, endsAt: endsAt?.toISOString() ?? null }))) return;
    setCode("");
    setMaxUses("");
    setEndsAt(null);
    setAdding(false);
  };

  return (
    <>
      <View style={styles.buttons}>
        <SmallButton icon="copy-outline" title="Copy event link" doneTitle="Copied" onPress={() => copyText(eventLink(slug))} />
        {adding ? null : <SmallButton icon="add" title="New code" onPress={() => setAdding(true)} />}
      </View>
      {adding ? (
        <Card style={{ gap: space.lg }}>
          <Field
            label="Code"
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
            maxLength={20}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="e.g. TEAM2027"
            hint="Leave it empty and we'll make one."
          />
          <Field label="Uses (optional)" value={maxUses} onChangeText={(t) => setMaxUses(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="No limit" />
          <DateTimeField label="Expires (optional)" value={endsAt} onChange={setEndsAt} minimum={new Date()} optional />
          <Button title="Create code" onPress={() => void add()} loading={action.busy === "add"} disabled={busy || (code.length > 0 && code.length < 3)} />
          {codes.length ? <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} disabled={busy} style={{ minHeight: 40 }} /> : null}
          <Muted style={{ fontSize: 13 }}>Codes aren't case-sensitive. A use counts only when someone registers.</Muted>
        </Card>
      ) : null}
      <Toast action={action} />
      {codes.map((c) => {
        const over = c.endsAt !== null && new Date(c.endsAt).getTime() <= Date.now();
        const usedUp = c.maxUses !== null && c.used >= c.maxUses;
        const status = !c.active ? "Off" : over ? "Expired" : usedUp ? "Used up" : "Active";
        return (
          <Card key={c.id} style={{ gap: space.md }}>
            <View style={styles.between}>
              <View style={{ flex: 1, gap: 3 }}>
                <Title size={19} style={{ letterSpacing: 0.5 }} selectable>
                  {c.code}
                </Title>
                <Muted style={{ fontSize: 13 }}>
                  {`${c.used.toLocaleString("en")}${c.maxUses === null ? "" : ` of ${c.maxUses.toLocaleString("en")}`} used${c.endsAt ? ` · ${over ? "expired" : "until"} ${eventDate(c.endsAt)}` : ""}`}
                </Muted>
              </View>
              <Badge label={status} tone={status === "Active" ? "success" : "info"} />
            </View>
            <View style={styles.buttons}>
              <SmallButton icon="copy-outline" title="Copy code" doneTitle="Copied" onPress={() => copyText(c.code)} label={`Copy ${c.code}`} />
              <SmallButton icon="link-outline" title="Link with code" doneTitle="Copied" onPress={() => copyText(`${eventLink(slug)}?code=${encodeURIComponent(c.code)}`)} label={`Copy a link with ${c.code} filled in`} />
              <SmallButton title={c.active ? "Switch off" : "Switch on"} disabled={busy} onPress={() => change(c.id, { kind: "code-active", codeId: c.id, active: !c.active })} label={`Switch ${c.code} ${c.active ? "off" : "on"}`} />
              {c.used === 0 ? (
                <SmallButton
                  icon="trash-outline"
                  title="Delete"
                  danger
                  disabled={busy}
                  label={`Delete ${c.code}`}
                  onPress={async () => {
                    if (await ask(`Delete ${c.code}?`, "Nobody has used it yet.", "Delete")) await change(c.id, { kind: "code-delete", codeId: c.id });
                  }}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
